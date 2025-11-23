"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.handlePurchase = exports.finalizeAccessAndMintNft = exports.initializeSigner = void 0;
// sol-backend/src/sol.ts
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const crypto = __importStar(require("crypto"));
const bn_js_1 = __importDefault(require("bn.js")); // For amounts in borsh
const umi_bundle_defaults_1 = require("@metaplex-foundation/umi-bundle-defaults");
const umi_1 = require("@metaplex-foundation/umi");
const mpl_toolbox_1 = require("@metaplex-foundation/mpl-toolbox");
const mpl_token_metadata_1 = require("@metaplex-foundation/mpl-token-metadata");
const web3_js_1 = require("@solana/web3.js");
const borsh = __importStar(require("@coral-xyz/borsh"));
const bs58_1 = __importDefault(require("bs58")); // <--- IMPORT BS58 FOR SIGNATURE ENCODING
// IMPORTANT: Use your LATEST deployed program ID from `anchor test` or `anchor deploy`
const PROGRAM_ID = new web3_js_1.PublicKey("AYJW85cZLrJHN3oVdoeC9Gq7CB7JyxSBHwNzNC3EZTtE"); // <<< ENSURE THIS IS YOUR CURRENT DEPLOYED ID
// Initialize UMI
const umi = (0, umi_bundle_defaults_1.createUmi)(process.env.RPC_URL || "https://api.devnet.solana.com")
    .use((0, mpl_toolbox_1.mplToolbox)())
    .use((0, mpl_token_metadata_1.mplTokenMetadata)());
// Signer Initialization (for server's wallet)
const initializeSigner = () => {
    try {
        const senderKeyPath = path.resolve(process.env.HOME || process.env.USERPROFILE || "", ".config/solana/devnet.json" // Ensure this is your server's keypair
        );
        if (!fs.existsSync(senderKeyPath)) {
            throw new Error(`Server keypair file not found at: ${senderKeyPath}`);
        }
        const senderSecret = JSON.parse(fs.readFileSync(senderKeyPath, "utf8"));
        const secretKey = Uint8Array.from(senderSecret);
        const keypair = umi.eddsa.createKeypairFromSecretKey(secretKey);
        const serverSigner = (0, umi_1.createSignerFromKeypair)(umi, keypair);
        umi.use((0, umi_1.keypairIdentity)(serverSigner));
        console.log("✅ Umi Signer (Server Wallet) initialized successfully as:", serverSigner.publicKey.toString());
        return serverSigner;
    }
    catch (error) {
        console.error("❌ Failed to initialize Umi signer:", error);
        throw error;
    }
};
exports.initializeSigner = initializeSigner;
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
    const buffer = Buffer.alloc(1000); // Should be large enough for the encoded data
    const span = buyAccessLayout.encode({
        cidHash: Array.from(cidHashBytes),
        encryptedKey: Array.from(encryptedKeyBytes),
        amount: amountLamportsBN,
    }, buffer);
    return Buffer.concat([discriminator, buffer.subarray(0, span)]);
}
// --- NEW FUNCTION for Phase 2: Finalizing purchase after client pays SOL ---
const finalizeAccessAndMintNft = (buyerWalletAddress, creatorWalletAddress, assetIpfsCid, assetEncryptedAesKeyBytes, assetPriceSol) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        if (!umi.identity.publicKey) {
            throw new Error("Umi identity (server's signer) not set. Ensure initializeSigner was called and succeeded.");
        }
        const serverWalletUmi = umi.identity;
        const buyerUmiKey = (0, umi_1.publicKey)(buyerWalletAddress);
        const creatorUmiKey = (0, umi_1.publicKey)(creatorWalletAddress);
        console.log(`[sol.ts] Finalizing purchase:
      Actual Buyer: ${buyerUmiKey.toString()}
      Content Creator: ${creatorUmiKey.toString()}
      Asset CID (encrypted file): ${assetIpfsCid}
      Price Paid: ${assetPriceSol} SOL`);
        // 1. Mint NFT to the actual buyer
        console.log(`[sol.ts] 🖼️ Minting NFT for buyer ${buyerUmiKey.toString()}...`);
        const nftMintAccount = umi.eddsa.generateKeypair();
        const nftSigner = (0, umi_1.createSignerFromKeypair)(umi, nftMintAccount);
        const nftMetadataUri = "https://gateway.lighthouse.storage/ipfs/bafkreihceeuuhbqzikqj6utsk23qwd6wiq3re6sxikgakdglvhyp3bdzpm";
        const nftName = `Access Pass: ${assetIpfsCid.substring(0, 10)}...`;
        const mintArgs = {
            mint: nftSigner,
            name: nftName,
            symbol: "ACCESS", // Should match your metadata JSON's symbol
            uri: nftMetadataUri,
            sellerFeeBasisPoints: (0, umi_1.percentAmount)(0, 2),
            isMutable: true,
            tokenOwner: buyerUmiKey,
            authority: serverWalletUmi,
            // collection: some({key: umiPublicKey("YOUR_COLLECTION_MINT_ADDRESS_HERE"), verified: false }), // Optional: if using collections
        };
        const mintResult = yield (0, mpl_token_metadata_1.createNft)(umi, mintArgs).sendAndConfirm(umi, { confirm: { commitment: 'confirmed' } });
        const nftMintSignatureString = bs58_1.default.encode(mintResult.signature);
        console.log(`[sol.ts] ✅ NFT Mint successful for buyer. Signature: ${nftMintSignatureString}`);
        // 2. Call the 'buy_access' instruction
        console.log("[sol.ts] 🔍 Preparing to call 'buy_access' on-chain program...");
        const cidHashBytesForPDA = crypto.createHash('sha256').update(assetIpfsCid).digest();
        const [accessPDA_web3js] = yield web3_js_1.PublicKey.findProgramAddress([Buffer.from("access"), new web3_js_1.PublicKey(creatorWalletAddress).toBuffer(), cidHashBytesForPDA], PROGRAM_ID);
        const accessPDAUmi = (0, umi_1.publicKey)(accessPDA_web3js.toBase58());
        console.log(`[sol.ts] Access PDA derived: ${accessPDAUmi.toString()} (using Creator: ${creatorWalletAddress})`);
        const purchaseAmountLamportsBN = new bn_js_1.default(Math.round(assetPriceSol * web3_js_1.LAMPORTS_PER_SOL).toString());
        const instructionData = getBuyAccessInstructionData(cidHashBytesForPDA, assetEncryptedAesKeyBytes, purchaseAmountLamportsBN);
        const buyAccessTx = (0, umi_1.transactionBuilder)().add({
            instruction: {
                programId: (0, umi_1.publicKey)(PROGRAM_ID.toBase58()),
                keys: [
                    { pubkey: serverWalletUmi.publicKey, isSigner: true, isWritable: true },
                    { pubkey: accessPDAUmi, isSigner: false, isWritable: true },
                    { pubkey: creatorUmiKey, isSigner: false, isWritable: false },
                    { pubkey: (0, umi_1.publicKey)(web3_js_1.SystemProgram.programId.toBase58()), isSigner: false, isWritable: false },
                ],
                data: instructionData,
            },
            signers: [serverWalletUmi],
            bytesCreatedOnChain: 0, // <<<< FIX APPLIED
        });
        console.log("[sol.ts] 📤 Sending 'buy_access' program transaction...");
        const buyAccessSignedTx = yield buyAccessTx.buildAndSign(umi);
        const buyAccessSignatureBytes = yield umi.rpc.sendTransaction(buyAccessSignedTx);
        const buyAccessSignatureString = bs58_1.default.encode(buyAccessSignatureBytes);
        console.log("[sol.ts] ✅ 'buy_access' transaction sent. Signature:", buyAccessSignatureString);
        console.log("[sol.ts] ⏳ Confirming 'buy_access' transaction...");
        const confirmation = yield umi.rpc.confirmTransaction(buyAccessSignatureBytes, { strategy: Object.assign({ type: "blockhash" }, (yield umi.rpc.getLatestBlockhash())) });
        if (confirmation.value.err) {
            console.error("[sol.ts] ❌ 'buy_access' Transaction failed confirmation:", confirmation.value.err);
            try {
                const failedTx = yield umi.rpc.getTransaction(buyAccessSignatureBytes);
                if ((_a = failedTx === null || failedTx === void 0 ? void 0 : failedTx.meta) === null || _a === void 0 ? void 0 : _a.logs) { // <<<< FIX APPLIED (logMessages to logs)
                    console.error("📜 Program Logs from failed 'buy_access' transaction:");
                    failedTx.meta.logs.forEach(log => console.error(log)); // <<<< FIX APPLIED (logMessages to logs)
                }
            }
            catch (logError) {
                console.error("Failed to fetch transaction logs for buy_access:", logError);
            }
            throw new Error(`'buy_access' transaction failed: ${JSON.stringify(confirmation.value.err)}`);
        }
        console.log("[sol.ts] ✅ 'buy_access' transaction confirmed successfully.");
        return {
            nftMintSignature: nftMintSignatureString,
            buyAccessSignature: buyAccessSignatureString,
        };
    }
    catch (error) {
        console.error("❌ Error during finalizeAccessAndMintNft in sol.ts:", error);
        const errorMessage = error.message || "Unknown error in finalizeAccessAndMintNft";
        const errorLogs = error.logs || (error.cause ? error.cause.logs : undefined);
        if (errorLogs)
            console.error("[sol.ts] Solana Error Logs:", errorLogs);
        throw new Error(`finalizeAccessAndMintNft failed: ${errorMessage}`);
    }
});
exports.finalizeAccessAndMintNft = finalizeAccessAndMintNft;
// Your existing handlePurchase function (for the old /upload route)
const handlePurchase = (toPublicKeyString, originalCidString, encryptedKeyBase64) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        if (!umi.identity.publicKey) {
            throw new Error("Umi identity (server's signer) not set. Call initializeSigner first for handlePurchase.");
        }
        const serverWalletUmi = umi.identity;
        const recipientUmiKey = (0, umi_1.publicKey)(toPublicKeyString);
        const amountSol = (0, umi_1.sol)(0.1); // Example amount for the old flow
        console.log(`[sol.ts] (Original handlePurchase) Attempting actions:
      From (Server): ${serverWalletUmi.publicKey.toString()}
      To (User/Recipient): ${recipientUmiKey.toString()}
      Original CID: ${originalCidString}`);
        console.log("[sol.ts] 🔁 (Original handlePurchase) Transferring SOL...");
        const transferResult = yield (0, mpl_toolbox_1.transferSol)(umi, {
            source: serverWalletUmi,
            destination: recipientUmiKey,
            amount: amountSol
        }).sendAndConfirm(umi, { confirm: { commitment: 'confirmed' } });
        const transferSigString = bs58_1.default.encode(transferResult.signature);
        console.log("[sol.ts] ✅ (Original handlePurchase) SOL Transfer successful. Signature:", transferSigString);
        console.log(`[sol.ts] 🖼️ (Original handlePurchase) Minting NFT for ${recipientUmiKey.toString()}...`);
        const nftMintAccount = umi.eddsa.generateKeypair();
        const nftSigner = (0, umi_1.createSignerFromKeypair)(umi, nftMintAccount);
        const nftMetadataUri = "https://magenta-able-porpoise-784.mypinata.cloud/ipfs/QmQAcytXzPW8vHGpsWkgS5Gjp5JaMDWFQsviArE83HEefU";
        const nftNameOldFlow = `Access Proof NFT (Old): ${originalCidString.substring(0, 8)}...`;
        const mintArgsOld = {
            mint: nftSigner,
            name: nftNameOldFlow,
            symbol: "OLDPROOF",
            uri: nftMetadataUri,
            sellerFeeBasisPoints: (0, umi_1.percentAmount)(0, 2),
            isMutable: false,
            tokenOwner: recipientUmiKey,
            authority: serverWalletUmi
        };
        const mintResult = yield (0, mpl_token_metadata_1.createNft)(umi, mintArgsOld).sendAndConfirm(umi, { confirm: { commitment: 'confirmed' } });
        const mintSigString = bs58_1.default.encode(mintResult.signature);
        console.log("[sol.ts] ✅ (Original handlePurchase) NFT Mint successful. Signature:", mintSigString);
        console.log("[sol.ts] 🔍 (Original handlePurchase) Deriving PDA for access account...");
        const creatorForPdaKey_web3js = new web3_js_1.PublicKey(toPublicKeyString); // Assuming recipient is the creator for PDA context here
        const cidHashBytesForPDA = crypto.createHash('sha256').update(originalCidString).digest();
        const encryptedKeyBytesForProgram = Buffer.from(encryptedKeyBase64, 'base64');
        if (encryptedKeyBytesForProgram.length !== 32) {
            throw new Error(`(Original handlePurchase) Encrypted key (from base64) must decode to 32 bytes, got ${encryptedKeyBytesForProgram.length}`);
        }
        const [accessPDA_web3js] = yield web3_js_1.PublicKey.findProgramAddress([Buffer.from("access"), creatorForPdaKey_web3js.toBuffer(), cidHashBytesForPDA], PROGRAM_ID);
        const accessPDAUmi = (0, umi_1.publicKey)(accessPDA_web3js.toBase58());
        console.log(`[sol.ts] (Original handlePurchase) Access PDA derived: ${accessPDAUmi.toString()}`);
        // Using the amount from SOL transfer for consistency if that was the intended price
        const instructionAmountBN = new bn_js_1.default(amountSol.basisPoints.toString());
        const instructionData = getBuyAccessInstructionData(cidHashBytesForPDA, encryptedKeyBytesForProgram, instructionAmountBN);
        const tx = (0, umi_1.transactionBuilder)().add({
            instruction: {
                programId: (0, umi_1.publicKey)(PROGRAM_ID.toBase58()),
                keys: [
                    { pubkey: serverWalletUmi.publicKey, isSigner: true, isWritable: true },
                    { pubkey: accessPDAUmi, isSigner: false, isWritable: true },
                    { pubkey: recipientUmiKey, isSigner: false, isWritable: false }, // Recipient is also the creator in this old flow context for PDA
                    { pubkey: (0, umi_1.publicKey)(web3_js_1.SystemProgram.programId.toBase58()), isSigner: false, isWritable: false },
                ],
                data: instructionData,
            },
            signers: [serverWalletUmi],
            bytesCreatedOnChain: 0, // <<<< FIX APPLIED
        });
        console.log("[sol.ts] 📤 (Original handlePurchase) Sending custom program transaction...");
        const signedTx = yield tx.buildAndSign(umi);
        const customProgramTxSigBytes = yield umi.rpc.sendTransaction(signedTx);
        const customProgramTxSigString = bs58_1.default.encode(customProgramTxSigBytes);
        console.log("[sol.ts] ✅ (Original handlePurchase) Custom transaction sent. Signature:", customProgramTxSigString);
        console.log("[sol.ts] ⏳ (Original handlePurchase) Confirming custom transaction...");
        const confirmation = yield umi.rpc.confirmTransaction(customProgramTxSigBytes, { strategy: Object.assign({ type: "blockhash" }, (yield umi.rpc.getLatestBlockhash())) });
        if (confirmation.value.err) {
            console.error("[sol.ts] ❌ (Original handlePurchase) Custom Transaction failed confirmation:", confirmation.value.err);
            try {
                const failedTx = yield umi.rpc.getTransaction(customProgramTxSigBytes);
                if ((_a = failedTx === null || failedTx === void 0 ? void 0 : failedTx.meta) === null || _a === void 0 ? void 0 : _a.logs) { // <<<< FIX APPLIED (logMessages to logs)
                    console.error("📜 Program Logs:");
                    failedTx.meta.logs.forEach(log => console.error(log)); // <<<< FIX APPLIED (logMessages to logs)
                }
            }
            catch (logError) {
                console.error("Failed to fetch transaction logs:", logError);
            }
            throw new Error(`(Original handlePurchase) Transaction failed: ${JSON.stringify(confirmation.value.err)}`);
        }
        console.log("[sol.ts] ✅ (Original handlePurchase) Custom transaction confirmed successfully.");
        return {
            transferSig: transferSigString,
            mintSig: mintSigString,
            customProgramTxSig: customProgramTxSigString
        };
    }
    catch (error) {
        console.error("❌ Error during original handlePurchase in sol.ts:", error);
        const errorMessage = error.message || "Unknown error in handlePurchase";
        const errorLogs = error.logs || (error.cause ? error.cause.logs : undefined);
        if (errorLogs)
            console.error("[sol.ts] Solana Error Logs:", errorLogs);
        throw new Error(`handlePurchase failed: ${errorMessage}`);
    }
});
exports.handlePurchase = handlePurchase;
