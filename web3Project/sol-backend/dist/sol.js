// sol-backend/src/sol.ts
// import * as fs from "fs"; // No longer needed by initializeSigner
// import * as path  from "path"; // No longer needed by initializeSigner
import * as crypto from "crypto";
import BN from "bn.js"; // For amounts in borsh
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { publicKey as umiPublicKey, sol, keypairIdentity, percentAmount, createSignerFromKeypair, transactionBuilder } from "@metaplex-foundation/umi";
import { mplToolbox, transferSol } from "@metaplex-foundation/mpl-toolbox";
import { mplTokenMetadata, createNft } from "@metaplex-foundation/mpl-token-metadata";
import { PublicKey as Web3JsPublicKey, SystemProgram, LAMPORTS_PER_SOL as WEB3JS_LAMPORTS_PER_SOL, SendTransactionError } from "@solana/web3.js";
import * as borsh from "@coral-xyz/borsh";
import bs58 from 'bs58';
// IMPORTANT: Use your LATEST deployed program ID
const PROGRAM_ID = new Web3JsPublicKey("AYJW85cZLrJHN3oVdoeC9Gq7CB7JyxSBHwNzNC3EZTtE"); // <<< ENSURE THIS IS YOUR CURRENT DEPLOYED ID
// Initialize UMI
const umi = createUmi(process.env.RPC_URL || "https://api.devnet.solana.com")
    .use(mplToolbox())
    .use(mplTokenMetadata());
// Signer Initialization (for server's wallet) - UPDATED
export const initializeSigner = () => {
    try {
        const serverWalletSecretKeyString = process.env.SERVER_WALLET_SECRET_KEY;
        if (!serverWalletSecretKeyString) {
            throw new Error("SERVER_WALLET_SECRET_KEY environment variable not set. Please set it in your hosting environment.");
        }
        let senderSecretNumbers;
        try {
            senderSecretNumbers = JSON.parse(serverWalletSecretKeyString);
            if (!Array.isArray(senderSecretNumbers) ||
                senderSecretNumbers.some(num => typeof num !== 'number')) {
                throw new Error("SERVER_WALLET_SECRET_KEY is not a valid JSON array of numbers.");
            }
        }
        catch (parseError) {
            console.error("Failed to parse SERVER_WALLET_SECRET_KEY. Ensure it's a string like '[10,20,...,30]'. Error:", parseError);
            throw new Error("SERVER_WALLET_SECRET_KEY is not valid JSON. It should be a string representation of a number array (e.g., '[1,2,3,...,64]')");
        }
        const secretKey = Uint8Array.from(senderSecretNumbers);
        const keypair = umi.eddsa.createKeypairFromSecretKey(secretKey);
        const serverSigner = createSignerFromKeypair(umi, keypair);
        umi.use(keypairIdentity(serverSigner));
        console.log("✅ Umi Signer (Server Wallet) initialized successfully as:", serverSigner.publicKey.toString());
        return serverSigner;
    }
    catch (error) {
        console.error("❌ Failed to initialize Umi signer:", error);
        if (error instanceof Error) {
            throw error;
        }
        throw new Error(`Failed to initialize Umi signer: ${String(error)}`);
    }
};
// Borsh layout for your 'buy_access' instruction's arguments
const buyAccessLayout = borsh.struct([
    borsh.array(borsh.u8(), 32, "cidHash"),
    borsh.array(borsh.u8(), 32, "encryptedKey"),
    borsh.u64("amount"),
]);
// Helper function to get instruction data for 'buy_access'
function getBuyAccessInstructionData(cidHashBytes, encryptedKeyBytes, amountLamportsBN) {
    const instructionName = "global:buy_access";
    const discriminator = crypto
        .createHash("sha256")
        .update(instructionName)
        .digest()
        .subarray(0, 8);
    if (cidHashBytes.length !== 32) {
        throw new Error(`CID hash bytes must be 32 bytes, got ${cidHashBytes.length}`);
    }
    if (encryptedKeyBytes.length !== 32) {
        throw new Error(`Encrypted key bytes must be 32 bytes, got ${encryptedKeyBytes.length}`);
    }
    const buffer = Buffer.alloc(1000); // Should be large enough
    const span = buyAccessLayout.encode({
        cidHash: Array.from(cidHashBytes),
        encryptedKey: Array.from(encryptedKeyBytes),
        amount: amountLamportsBN,
    }, buffer);
    return Buffer.concat([discriminator, buffer.subarray(0, span)]);
}
export const finalizeAccessAndMintNft = async (buyerWalletAddress, creatorWalletAddress, assetIpfsCid, assetEncryptedAesKeyBytes, assetPriceSol) => {
    try {
        if (!umi.identity.publicKey) {
            throw new Error("Umi identity (server's signer) not set. Ensure initializeSigner was called and succeeded.");
        }
        const serverWalletUmi = umi.identity;
        const buyerUmiKey = umiPublicKey(buyerWalletAddress);
        const creatorUmiKey = umiPublicKey(creatorWalletAddress);
        console.log(`[sol.ts] Finalizing purchase: ...`); // Abbreviated for brevity
        // 1. Mint NFT
        console.log(`[sol.ts] 🖼️ Minting NFT for buyer ${buyerUmiKey.toString()}...`);
        const nftMintAccount = umi.eddsa.generateKeypair();
        const nftSigner = createSignerFromKeypair(umi, nftMintAccount);
        const nftMetadataUri = "https://gateway.lighthouse.storage/ipfs/bafkreihceeuuhbqzikqj6utsk23qwd6wiq3re6sxikgakdglvhyp3bdzpm";
        const nftName = `Access Pass: ${assetIpfsCid.substring(0, 10)}...`;
        const mintArgs = {
            mint: nftSigner, name: nftName, symbol: "ACCESS", uri: nftMetadataUri,
            sellerFeeBasisPoints: percentAmount(0, 2), isMutable: true,
            tokenOwner: buyerUmiKey, authority: serverWalletUmi,
        };
        const mintResult = await createNft(umi, mintArgs).sendAndConfirm(umi, { confirm: { commitment: 'confirmed' } });
        const nftMintSignatureString = bs58.encode(mintResult.signature);
        console.log(`[sol.ts] ✅ NFT Mint successful for buyer. Signature: ${nftMintSignatureString}`);
        // 2. Call 'buy_access'
        console.log("[sol.ts] 🔍 Preparing to call 'buy_access' on-chain program...");
        const cidHashBytesForPDA = crypto.createHash('sha256').update(assetIpfsCid).digest();
        const [accessPDA_web3js] = await Web3JsPublicKey.findProgramAddress([Buffer.from("access"), new Web3JsPublicKey(creatorWalletAddress).toBuffer(), cidHashBytesForPDA], PROGRAM_ID);
        const accessPDAUmi = umiPublicKey(accessPDA_web3js.toBase58());
        const purchaseAmountLamportsBN = new BN(Math.round(assetPriceSol * WEB3JS_LAMPORTS_PER_SOL).toString());
        const instructionData = getBuyAccessInstructionData(cidHashBytesForPDA, assetEncryptedAesKeyBytes, purchaseAmountLamportsBN);
        const buyAccessTx = transactionBuilder().add({
            instruction: {
                programId: umiPublicKey(PROGRAM_ID.toBase58()),
                keys: [
                    { pubkey: serverWalletUmi.publicKey, isSigner: true, isWritable: true },
                    { pubkey: accessPDAUmi, isSigner: false, isWritable: true },
                    { pubkey: creatorUmiKey, isSigner: false, isWritable: false },
                    { pubkey: umiPublicKey(SystemProgram.programId.toBase58()), isSigner: false, isWritable: false },
                ], data: instructionData,
            },
            signers: [serverWalletUmi],
            bytesCreatedOnChain: 0,
        });
        console.log("[sol.ts] 📤 Sending 'buy_access' program transaction...");
        const buyAccessSignedTx = await buyAccessTx.buildAndSign(umi);
        const buyAccessSignatureBytes = await umi.rpc.sendTransaction(buyAccessSignedTx);
        const buyAccessSignatureString = bs58.encode(buyAccessSignatureBytes);
        console.log("[sol.ts] ✅ 'buy_access' transaction sent. Signature:", buyAccessSignatureString);
        console.log("[sol.ts] ⏳ Confirming 'buy_access' transaction...");
        const confirmation = await umi.rpc.confirmTransaction(buyAccessSignatureBytes, { strategy: { type: "blockhash", ...(await umi.rpc.getLatestBlockhash()) } });
        if (confirmation.value.err) {
            console.error("[sol.ts] ❌ 'buy_access' Transaction failed confirmation:", confirmation.value.err);
            try {
                const failedTx = await umi.rpc.getTransaction(buyAccessSignatureBytes);
                if (failedTx?.meta?.logs) {
                    console.error("📜 Program Logs from failed 'buy_access' transaction:");
                    failedTx.meta.logs.forEach(log => console.error(log));
                }
            }
            catch (logError) {
                console.error("Failed to fetch transaction logs for buy_access:", logError);
            }
            throw new Error(`'buy_access' transaction failed: ${JSON.stringify(confirmation.value.err)}`);
        }
        console.log("[sol.ts] ✅ 'buy_access' transaction confirmed successfully.");
        return { nftMintSignature: nftMintSignatureString, buyAccessSignature: buyAccessSignatureString, };
    }
    catch (error) {
        console.error("❌ Error during finalizeAccessAndMintNft in sol.ts:", error);
        let errorMessage = "Unknown error in finalizeAccessAndMintNft";
        let errorLogs = undefined;
        if (error instanceof Error) {
            errorMessage = error.message;
            const anyError = error;
            if (Array.isArray(anyError.logs)) {
                errorLogs = anyError.logs;
            }
            else if (anyError.cause && Array.isArray(anyError.cause.logs)) {
                errorLogs = anyError.cause.logs;
            }
            else if (error instanceof SendTransactionError && anyError.logs) {
                errorLogs = anyError.logs;
            }
        }
        else if (typeof error === 'string') {
            errorMessage = error;
        }
        else if (typeof error === 'object' && error !== null && 'message' in error) {
            errorMessage = String(error.message);
        }
        if (errorLogs) {
            console.error("[sol.ts] Solana Error Logs from finalizeAccessAndMintNft:", errorLogs);
        }
        throw new Error(`finalizeAccessAndMintNft failed: ${errorMessage}`);
    }
};
export const handlePurchase = async (toPublicKeyString, originalCidString, encryptedKeyBase64) => {
    try {
        if (!umi.identity.publicKey) {
            throw new Error("Umi identity (server's signer) not set. Call initializeSigner first for handlePurchase.");
        }
        const serverWalletUmi = umi.identity;
        const recipientUmiKey = umiPublicKey(toPublicKeyString);
        const amountSol = sol(0.1);
        console.log(`[sol.ts] (Original handlePurchase) Attempting actions: ...`); // Abbreviated
        console.log("[sol.ts] 🔁 (Original handlePurchase) Transferring SOL...");
        const transferResult = await transferSol(umi, {
            source: serverWalletUmi, destination: recipientUmiKey, amount: amountSol
        }).sendAndConfirm(umi, { confirm: { commitment: 'confirmed' } });
        const transferSigString = bs58.encode(transferResult.signature);
        console.log("[sol.ts] ✅ (Original handlePurchase) SOL Transfer successful. Signature:", transferSigString);
        console.log(`[sol.ts] 🖼️ (Original handlePurchase) Minting NFT for ${recipientUmiKey.toString()}...`);
        const nftMintAccount = umi.eddsa.generateKeypair();
        const nftSigner = createSignerFromKeypair(umi, nftMintAccount);
        const nftMetadataUri = "https://magenta-able-porpoise-784.mypinata.cloud/ipfs/QmQAcytXzPW8vHGpsWkgS5Gjp5JaMDWFQsviArE83HEefU";
        const nftNameOldFlow = `Access Proof NFT (Old): ${originalCidString.substring(0, 8)}...`;
        const mintArgsOld = {
            mint: nftSigner, name: nftNameOldFlow, symbol: "OLDPROOF", uri: nftMetadataUri,
            sellerFeeBasisPoints: percentAmount(0, 2), isMutable: false,
            tokenOwner: recipientUmiKey, authority: serverWalletUmi
        };
        const mintResult = await createNft(umi, mintArgsOld).sendAndConfirm(umi, { confirm: { commitment: 'confirmed' } });
        const mintSigString = bs58.encode(mintResult.signature);
        console.log("[sol.ts] ✅ (Original handlePurchase) NFT Mint successful. Signature:", mintSigString);
        console.log("[sol.ts] 🔍 (Original handlePurchase) Deriving PDA for access account...");
        const creatorForPdaKey_web3js = new Web3JsPublicKey(toPublicKeyString);
        const cidHashBytesForPDA = crypto.createHash('sha256').update(originalCidString).digest();
        const encryptedKeyBytesForProgram = Buffer.from(encryptedKeyBase64, 'base64');
        if (encryptedKeyBytesForProgram.length !== 32) {
            throw new Error(`(Original handlePurchase) Encrypted key (from base64) must decode to 32 bytes, got ${encryptedKeyBytesForProgram.length}`);
        }
        const [accessPDA_web3js] = await Web3JsPublicKey.findProgramAddress([Buffer.from("access"), creatorForPdaKey_web3js.toBuffer(), cidHashBytesForPDA], PROGRAM_ID);
        const accessPDAUmi = umiPublicKey(accessPDA_web3js.toBase58());
        const instructionAmountBN = new BN(amountSol.basisPoints.toString());
        const instructionData = getBuyAccessInstructionData(cidHashBytesForPDA, encryptedKeyBytesForProgram, instructionAmountBN);
        const tx = transactionBuilder().add({
            instruction: {
                programId: umiPublicKey(PROGRAM_ID.toBase58()),
                keys: [
                    { pubkey: serverWalletUmi.publicKey, isSigner: true, isWritable: true },
                    { pubkey: accessPDAUmi, isSigner: false, isWritable: true },
                    { pubkey: recipientUmiKey, isSigner: false, isWritable: false },
                    { pubkey: umiPublicKey(SystemProgram.programId.toBase58()), isSigner: false, isWritable: false },
                ], data: instructionData,
            },
            signers: [serverWalletUmi],
            bytesCreatedOnChain: 0,
        });
        console.log("[sol.ts] 📤 (Original handlePurchase) Sending custom program transaction...");
        const signedTx = await tx.buildAndSign(umi);
        const customProgramTxSigBytes = await umi.rpc.sendTransaction(signedTx);
        const customProgramTxSigString = bs58.encode(customProgramTxSigBytes);
        console.log("[sol.ts] ✅ (Original handlePurchase) Custom transaction sent. Signature:", customProgramTxSigString);
        console.log("[sol.ts] ⏳ (Original handlePurchase) Confirming custom transaction...");
        const confirmation = await umi.rpc.confirmTransaction(customProgramTxSigBytes, { strategy: { type: "blockhash", ...(await umi.rpc.getLatestBlockhash()) } });
        if (confirmation.value.err) {
            console.error("[sol.ts] ❌ (Original handlePurchase) Custom Transaction failed confirmation:", confirmation.value.err);
            try {
                const failedTx = await umi.rpc.getTransaction(customProgramTxSigBytes);
                if (failedTx?.meta?.logs) {
                    console.error("📜 Program Logs:");
                    failedTx.meta.logs.forEach(log => console.error(log));
                }
            }
            catch (logError) {
                console.error("Failed to fetch transaction logs:", logError);
            }
            throw new Error(`(Original handlePurchase) Transaction failed: ${JSON.stringify(confirmation.value.err)}`);
        }
        console.log("[sol.ts] ✅ (Original handlePurchase) Custom transaction confirmed successfully.");
        return {
            transferSig: transferSigString, mintSig: mintSigString, customProgramTxSig: customProgramTxSigString
        };
    }
    catch (error) {
        console.error("❌ Error during original handlePurchase in sol.ts:", error);
        let errorMessage = "Unknown error in handlePurchase";
        let errorLogs = undefined;
        if (error instanceof Error) {
            errorMessage = error.message;
            const anyError = error;
            if (Array.isArray(anyError.logs)) {
                errorLogs = anyError.logs;
            }
            else if (anyError.cause && Array.isArray(anyError.cause.logs)) {
                errorLogs = anyError.cause.logs;
            }
            else if (error instanceof SendTransactionError && anyError.logs) {
                errorLogs = anyError.logs;
            }
        }
        else if (typeof error === 'string') {
            errorMessage = error;
        }
        else if (typeof error === 'object' && error !== null && 'message' in error) {
            errorMessage = String(error.message);
        }
        if (errorLogs) {
            console.error("[sol.ts] Solana Error Logs from handlePurchase:", errorLogs);
        }
        throw new Error(`handlePurchase failed: ${errorMessage}`);
    }
};
//# sourceMappingURL=sol.js.map