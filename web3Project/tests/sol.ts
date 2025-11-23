import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import BN from "bn.js"; // For amounts in borsh
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import {
  publicKey as umiPublicKey,
  sol,
  keypairIdentity,
  percentAmount,
  createSignerFromKeypair,
  transactionBuilder,
  some, // For Option types in Umi, like 'some'
  none, // For Option types in Umi, like 'none'
} from "@metaplex-foundation/umi";

// Using namespace import to fix module resolution issues in Node.js
import * as mpl_toolbox from "@metaplex-foundation/mpl-toolbox";
const { mplToolbox, transferSol } = mpl_toolbox;

import * as mpl_metadata from "@metaplex-foundation/mpl-token-metadata";
const { mplTokenMetadata, createNft, transferV1, TokenStandard } = mpl_metadata;

import { PublicKey as Web3JsPublicKey, SystemProgram, LAMPORTS_PER_SOL as WEB3JS_LAMPORTS_PER_SOL, TransactionInstruction } from "@solana/web3.js";
import * as borsh from "@coral-xyz/borsh";
import bs58 from 'bs58';

// Load environment variables (ensure .env file is present in backend root)
import dotenv from 'dotenv';
dotenv.config();

// IMPORTANT: Use your LATEST deployed program ID from `anchor test` or `anchor deploy`
// This must match the PROGRAM_ID in your deployed Anchor program
const PROGRAM_ID = new Web3JsPublicKey("7wD2DkyADDBcXnMkUUUfsacyXeHhBiDhBvZ451agrLcZ"); // <<< ENSURE THIS IS YOUR CURRENT DEPLOYED ID

// Initialize UMI client. This `umi` instance will be configured with the server's identity.
// It's created here, but its identity is set in `initializeSigner`.
const umi = createUmi(process.env.RPC_URL || "https://api.devnet.solana.com")
  .use(mplToolbox())
  .use(mplTokenMetadata());

// Signer Initialization (for server's wallet)
// This sets the server's keypair as the default signer for Umi transactions.
export const initializeSigner = () => {
  try {
    const senderKeyPath = path.resolve(
      process.env.HOME || process.env.USERPROFILE || "",
      ".config/solana/devnet.json" // Ensure this is your server's keypair
    );
    if (!fs.existsSync(senderKeyPath)) {
      throw new Error(`Server keypair file not found at: ${senderKeyPath}`);
    }
    const senderSecret = JSON.parse(fs.readFileSync(senderKeyPath, "utf8"));
    const secretKey = Uint8Array.from(senderSecret);
    const keypair = umi.eddsa.createKeypairFromSecretKey(secretKey);
    const serverSigner = createSignerFromKeypair(umi, keypair);
    umi.use(keypairIdentity(serverSigner)); // Set server keypair as the signer
    console.log("✅ Umi Signer (Server Wallet) initialized successfully as:", serverSigner.publicKey.toString());
    return serverSigner.publicKey.toString(); // Return public key string for server.js compatibility
  } catch (error) {
    console.error("❌ Failed to initialize Umi signer:", error);
    throw error;
  }
};

// Borsh layout for your 'buy_access' instruction's arguments
const buyAccessLayout = borsh.struct([
  borsh.array(borsh.u8(), 32, "cidHash"),
  borsh.array(borsh.u8(), 32, "encryptedKey"),
  borsh.u64("amount"),
]);

// Helper function to get instruction data for 'buy_access'
function getBuyAccessInstructionData(
  cidHashBytes: Buffer,
  encryptedKeyBytes: Buffer,
  amountLamportsBN: BN
): Buffer {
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

  const buffer = Buffer.alloc(1000); // Allocate enough space
  const span = buyAccessLayout.encode(
    {
      cidHash: Array.from(cidHashBytes),
      encryptedKey: Array.from(encryptedKeyBytes),
      amount: amountLamportsBN,
    },
    buffer
  );
  return Buffer.concat([discriminator, buffer.subarray(0, span)]);
}


// --- NEW FUNCTION: Mint Metaplex NFT at Listing Time ---
// This function is called by server.js's /api/creator/upload endpoint
export const mintMetaplexNft = async (nftName: string, nftSymbol: string, nftMetadataIpfsUri: string) => {
    try {
        if (!umi.identity.publicKey) {
            throw new Error("Umi identity (server's signer) not set. Ensure initializeSigner was called and succeeded.");
        }

        const nftMintAccount = umi.eddsa.generateKeypair();
        const nftSigner = createSignerFromKeypair(umi, nftMintAccount);

        console.log(`[sol.ts] 🖼️ Attempting to mint NFT: "${nftName}" (Symbol: "${nftSymbol}")`);
        console.log(`[sol.ts] Metadata URI: ${nftMetadataIpfsUri}`);
        console.log(`[sol.ts] NFT Mint Account Public Key (generated): ${nftMintAccount.publicKey.toString()}`);

        // The token owner will default to the authority (the server's wallet).
        const mintResult = await createNft(umi, {
            mint: nftSigner,
            name: nftName,
            symbol: nftSymbol,
            uri: nftMetadataIpfsUri,
            sellerFeeBasisPoints: percentAmount(0, 2),
            isMutable: true,
            authority: umi.identity,
            tokenStandard: TokenStandard.NonFungible,
            collection: none(),
        }).sendAndConfirm(umi, { confirm: { commitment: 'confirmed' } });

        const nftMintSignatureString = bs58.encode(mintResult.signature);
        console.log(`[sol.ts] ✅ NFT Mint successful. Signature: ${nftMintSignatureString}`);
        console.log(`[sol.ts] Minted NFT Public Key: ${nftMintAccount.publicKey.toString()}`);

        return {
            nftMintAccountAddress: nftMintAccount.publicKey.toString(),
            nftMintSignature: nftMintSignatureString
        };

    } catch (error) {
        console.error("❌ Error during mintMetaplexNft in sol.ts:", error);
        const errorMessage = (error as any).message || "Unknown error in mintMetaplexNft";
        const errorLogs = (error as any).logs || ((error as any).cause ? (error as any).cause.logs : undefined);
        if (errorLogs) console.error("[sol.ts] Solana Error Logs:", errorLogs);
        throw new Error(`mintMetaplexNft failed: ${errorMessage}`);
    }
};


// --- NEW FUNCTION: Finalize Access AND Transfer NFT on Purchase ---
// This function is called by server.js's /api/purchase/finalize endpoint
export const finalizeAccessAndTransferNft = async (
  buyerWalletAddress: string,
  creatorWalletAddress: string,
  assetIpfsCid: string,
  assetEncryptedAesKeyBytes: Buffer,
  assetPriceSol: number,
  mintedNftAccountAddress: string
) => {
  try {
    if (!umi.identity.publicKey) {
      throw new Error("Umi identity (server's signer) not set. Ensure initializeSigner was called and succeeded.");
    }
    const serverWalletUmi = umi.identity;
    const buyerUmiKey = umiPublicKey(buyerWalletAddress);
    const creatorUmiKey = umiPublicKey(creatorWalletAddress);
    const mintedNftUmiKey = umiPublicKey(mintedNftAccountAddress);

    console.log(`[sol.ts] 🚀 Finalizing purchase:`);
    console.log(`  NFT to transfer: ${mintedNftUmiKey.toString()}`);
    console.log(`  Buyer: ${buyerUmiKey.toString()}`);
    console.log(`  Creator: ${creatorUmiKey.toString()}`);
    console.log(`  Asset CID (encrypted file): ${assetIpfsCid}`);
    console.log(`  Price Paid (SOL, for program): ${assetPriceSol}`);

    // --- Build Instructions ---
    console.log("[sol.ts] ➡️ Building NFT transfer instruction...");
    const transferIx = transferV1(umi, {
        mint: mintedNftUmiKey,
        authority: serverWalletUmi,
        tokenOwner: serverWalletUmi.publicKey,
        destinationOwner: buyerUmiKey,
        tokenStandard: TokenStandard.NonFungible,
        amount: 1,
    });

    console.log("[sol.ts] 🔍 Building custom program instruction...");
    const cidHashBytesForPDA = crypto.createHash('sha256').update(assetIpfsCid).digest();
    const creatorWeb3JsKey = new Web3JsPublicKey(creatorWalletAddress);
    const [accessPDA_web3js] = Web3JsPublicKey.findProgramAddressSync(
      [Buffer.from("access"), creatorWeb3JsKey.toBuffer(), cidHashBytesForPDA],
      PROGRAM_ID
    );
    const accessPDAUmi = umiPublicKey(accessPDA_web3js.toBase58());
    const purchaseAmountLamportsBN = new BN(Math.round(assetPriceSol * WEB3JS_LAMPORTS_PER_SOL));
    const instructionData = getBuyAccessInstructionData(cidHashBytesForPDA, assetEncryptedAesKeyBytes, purchaseAmountLamportsBN);

    // --- Combine instructions into one transaction ---
    console.log("[sol.ts] ⚛️ Combining instructions into a single atomic transaction...");
    const finalTransaction = transactionBuilder()
      .add(transferIx)
      .add({
        instruction: {
          programId: umiPublicKey(PROGRAM_ID.toBase58()),
          keys: [
            { pubkey: serverWalletUmi.publicKey, isSigner: true, isWritable: true },
            { pubkey: accessPDAUmi, isSigner: false, isWritable: true },
            { pubkey: buyerUmiKey, isSigner: false, isWritable: false },
            { pubkey: creatorUmiKey, isSigner: false, isWritable: true },
            { pubkey: umiPublicKey(SystemProgram.programId.toBase58()), isSigner: false, isWritable: false },
          ],
          data: instructionData,
        },
        signers: [serverWalletUmi],
      });

    // --- Send and Confirm the single transaction ---
    console.log("[sol.ts] 📤 Sending combined transaction...");
    const result = await finalTransaction.sendAndConfirm(umi, { confirm: { commitment: 'confirmed' } });
    const finalSignature = bs58.encode(result.signature);
    console.log(`[sol.ts] ✅ Combined transaction successful. Signature: ${finalSignature}`);

    return {
      // Return the single signature for both operations
      nftTransferSignature: finalSignature,
      buyAccessSignature: finalSignature,
    };

  } catch (error) {
    console.error("❌ Error during finalizeAccessAndTransferNft in sol.ts:", error);
    const errorMessage = (error as any).message || "Unknown error in finalizeAccessAndTransferNft";
    const errorLogs = (error as any).logs || ((error as any).cause ? (error as any).cause.logs : undefined);
    if (errorLogs) console.error("[sol.ts] Solana Error Logs:", errorLogs);
    throw new Error(`finalizeAccessAndTransferNft failed: ${errorMessage}`);
  }
};


// Your existing handlePurchase function (for the old /upload route)
export const handlePurchase = async (
  toPublicKeyString: string,
  originalCidString: string,
  encryptedKeyBase64: string
) => {
  try {
    if (!umi.identity.publicKey) {
      throw new Error("Umi identity (server's signer) not set. Call initializeSigner first for handlePurchase.");
    }
    const serverWalletUmi = umi.identity;
    const recipientUmiKey = umiPublicKey(toPublicKeyString);
    const amountSol = sol(0.1);

    console.log(`[sol.ts] (Original handlePurchase) Attempting actions:
      From (Server): ${serverWalletUmi.publicKey.toString()}
      To (User/Recipient): ${recipientUmiKey.toString()}
      Original CID: ${originalCidString}`);

    console.log("[sol.ts] 🔁 (Original handlePurchase) Transferring SOL...");
    const transferResult = await transferSol(umi, {
      source: serverWalletUmi,
      destination: recipientUmiKey,
      amount: amountSol
    }).sendAndConfirm(umi, { confirm: { commitment: 'confirmed' } });
    const transferSigString = bs58.encode(transferResult.signature);
    console.log("[sol.ts] ✅ (Original handlePurchase) SOL Transfer successful. Signature:", transferSigString);

    console.log(`[sol.ts] 🖼️ (Original handlePurchase) Minting NFT for ${recipientUmiKey.toString()}...`);
    const nftMintAccount = umi.eddsa.generateKeypair();
    const nftSigner = createSignerFromKeypair(umi, nftMintAccount);
    const nftMetadataUri = "https://magenta-able-porpoise-784.mypinata.cloud/ipfs/QmQAcytXzPW8vHGpsWkgS5Gjp5JaMDWFQsviArE83HEefU";
    const nftNameOldFlow = `Access Proof NFT (Old): ${originalCidString.substring(0,8)}...`;

    const mintArgsOld = {
        mint: nftSigner,
        name: nftNameOldFlow,
        symbol: "OLDPROOF",
        uri: nftMetadataUri,
        sellerFeeBasisPoints: percentAmount(0,2),
        isMutable: false,
        tokenOwner: recipientUmiKey,
        authority: serverWalletUmi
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

    const [accessPDA_web3js] = Web3JsPublicKey.findProgramAddressSync(
      [Buffer.from("access"), creatorForPdaKey_web3js.toBuffer(), cidHashBytesForPDA], PROGRAM_ID
    );
    const accessPDAUmi = umiPublicKey(accessPDA_web3js.toBase58());
    console.log(`[sol.ts] (Original handlePurchase) Access PDA derived: ${accessPDAUmi.toString()}`);

    const instructionAmountBN = new BN(amountSol.basisPoints.toString());
    const instructionData = getBuyAccessInstructionData(cidHashBytesForPDA, encryptedKeyBytesForProgram, instructionAmountBN);

    const tx = transactionBuilder().add({
      instruction: {
        programId: umiPublicKey(PROGRAM_ID.toBase58()),
        keys: [
          { pubkey: serverWalletUmi.publicKey, isSigner: true, isWritable: true },
          { pubkey: accessPDAUmi, isSigner: false, isWritable: true },
          { pubkey: recipientUmiKey, isSigner: false, isWritable: true },
          { pubkey: umiPublicKey(SystemProgram.programId.toBase58()), isSigner: false, isWritable: false },
        ],
        data: instructionData,
      },
      signers: [serverWalletUmi],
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
      try { const failedTx = await umi.rpc.getTransaction(customProgramTxSigBytes); if (failedTx?.meta?.logMessages) { console.error("📜 Program Logs:"); failedTx.meta.logMessages.forEach(log => console.error(log)); } } catch (logError) { console.error("Failed to fetch transaction logs:", logError); }
      throw new Error(`(Original handlePurchase) Transaction failed: ${JSON.stringify(confirmation.value.err)}`);
    }
    console.log("[sol.ts] ✅ (Original handlePurchase) Custom transaction confirmed successfully.");

    return {
      transferSig: transferSigString,
      mintSig: mintSigString,
      customProgramTxSig: customProgramTxSigString
    };
  } catch (error) {
    console.error("❌ Error during original handlePurchase in sol.ts:", error);
    const errorMessage = (error as any).message || "Unknown error in handlePurchase";
    const errorLogs = (error as any).logs || ((error as any).cause ? (error as any).cause.logs : undefined);
    if (errorLogs) console.error("[sol.ts] Solana Error Logs:", errorLogs);
    throw new Error(`handlePurchase failed: ${errorMessage}`);
  }
};