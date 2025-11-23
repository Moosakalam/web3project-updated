export declare const initializeSigner: () => import("@metaplex-foundation/umi").KeypairSigner;
export declare const finalizeAccessAndMintNft: (buyerWalletAddress: string, creatorWalletAddress: string, assetIpfsCid: string, assetEncryptedAesKeyBytes: Buffer, assetPriceSol: number) => Promise<{
    nftMintSignature: string;
    buyAccessSignature: string;
}>;
export declare const handlePurchase: (toPublicKeyString: string, originalCidString: string, encryptedKeyBase64: string) => Promise<{
    transferSig: string;
    mintSig: string;
    customProgramTxSig: string;
}>;
