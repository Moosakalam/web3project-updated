// =================================================================
// FILE: sol-backend/server.js
// =================================================================

import express from 'express';
import multer from 'multer';
import crypto from 'crypto';
import FormData from 'form-data';
import axios from 'axios';
import path from 'path';
import { fileURLToPath } from 'url';
import cors from 'cors';
import fs from 'fs/promises';

// --- UPDATED: Import new functions from sol.ts ---
import {
    initializeSigner,
    handlePurchase, // Keep for backward compatibility with the old /upload route
    mintMetaplexNft, // NEW: For minting NFT at listing time
    finalizeAccessAndTransferNft // UPDATED: For transferring NFT and granting access at purchase time
} from '../tests/sol.ts'; // IMPORTANT: Adjust this path if '../tests/sol.ts' is not correct for your project structure

const app = express();
const PORT = 4000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LISTINGS_FILE_PATH = path.join(__dirname, 'listings.json'); // This will store listed content info

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Multer now handles two file fields for /api/creator/upload
const upload = multer({ storage: multer.memoryStorage() });

const ALGORITHM = 'aes-256-cbc';
// IMPORTANT: Replace this with your actual Pinata JWT.
// Consider using environment variables (process.env.PINATA_JWT) for production.
const PINATA_JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySW5mb3JtYXRpb24iOnsiaWQiOiJjNjA0OTRjZC04NjUwLTQ3MDUtOWY4OS05ZGNiYTQzYTZhZjkiLCJlbWFpbCI6InNoYWlrbW9vc2FrQGdtYWlsLmNvbSIsImVtYWlsX3ZlcmlmaWVkIjp0cnVlLCJwaW5fcG9saWN5Ijp7InJlZ2lvbnMiOlt7ImRlc2lyZWRSZXBsaWNhdGlvbkNvdW50IjoxLCJpZCI6IkZSQTEifSx7ImRlc2lyZWRSZXBsaWNhdGlvbkNvdW50IjoxLCJpZCI6Ik5ZQzEifV0sInZlcnNpb24iOjF9LCJtZmFfZW5hYmxlZCI6ZmFsc2UsInN0YXR1cyI6IkFDVElWRSJ9LCJhdXRoZW50aWNhdGlvblR5cGUiOiJzY29wZWRLZXkiLCJzY29wZWRLZXlLZXkiOiJlYmFlNTM4M2M1ZjAyMGE1NjVmMiIsInNjb3BlZEtleVNlY3JldCI6ImUxNDk2MGY4NTI1MjE5NTljNzI4MGI4NzdhZWI0NGIzMTU1NDc0MTU0OTg1M2M3OWRhNjA3YmNlODZhYmM1Y2EiLCJleHAiOjE3ODQzMDYzNzN9.vW9QO0HQbkrEVJpZ6cDjrFTWLDAYGVL6ASlK-U9REYQ';


// --- Utility Functions ---
function generateAesKey() { return crypto.randomBytes(32); }
function encryptBuffer(buffer, key) {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
    return Buffer.concat([iv, encrypted]);
}
function decryptBuffer(buffer, key) {
    const iv = buffer.slice(0, 16);
    const encrypted = buffer.slice(16);
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

// Function to calculate SHA256 hash of a buffer
function calculateSha256(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
}

// Dummy function to get PDF page count (replace with a proper library like `pdf-parse` or similar if needed)
async function getPdfPageCount(buffer, mimetype) {
    if (mimetype === 'application/pdf') {
        console.warn("WARNING: getPdfPageCount is a dummy function. Integrate a PDF parsing library for accurate page counts.");
        return 1; // Placeholder for now
    }
    return 0; // Not a PDF, or unknown
}

import originalFetch from 'node-fetch';
async function fetchWithRetry(url, retries = 3, delay = 1000) {
    for (let i = 0; i < retries; i++) {
        const res = await originalFetch(url);
        if (res.status !== 429) return res;
        console.warn(`⚠️ Retry ${i + 1}/${retries} due to 429 on ${url}`);
        await new Promise(r => setTimeout(r, delay));
    }
    throw new Error(`Too many requests (429) to ${url} after ${retries} retries`);
}

// --- Helper functions for listings.json ---
async function readListings() {
    try {
        const data = await fs.readFile(LISTINGS_FILE_PATH, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        if (error.code === 'ENOENT') {
            console.log("listings.json not found, creating it with an empty array.");
            await writeListings([]);
            return [];
        }
        console.error("Error reading listings file:", error);
        throw error;
    }
}
async function writeListings(listings) {
    try {
        await fs.writeFile(LISTINGS_FILE_PATH, JSON.stringify(listings, null, 2), 'utf8');
    } catch (error) {
        console.error("Error writing listings file:", error);
        throw error;
    }
}

// --- Routes ---
app.get('/', (req, res) => {
    res.render('index.ejs', { message: "Welcome to the DigitalSecure Platform" });
});

// --- UPDATED: /api/creator/upload route for NFT metadata and cover image ---
app.post('/api/creator/upload', upload.fields([
    { name: 'contentFile', maxCount: 1 },
    { name: 'nftCoverImage', maxCount: 1 }
]), async (req, res) => {
    console.log("--- Handling /api/creator/upload ---");
    console.log("Received req.body:", JSON.stringify(req.body, null, 2));
    console.log("Received req.files:", req.files ? Object.keys(req.files).join(', ') : "No files object received");

    try {
        const contentFile = req.files && req.files['contentFile'] ? req.files['contentFile'][0] : null;
        const nftCoverImage = req.files && req.files['nftCoverImage'] ? req.files['nftCoverImage'][0] : null;

        if (!contentFile) return res.status(400).json({ message: 'No content file provided for asset.' });
        if (!nftCoverImage) return res.status(400).json({ message: 'No NFT cover image provided.' });

        // Destructure all expected fields
        const { assetName, description, price, creatorPublicKey, nftName, nftDescription } = req.body;

        if (!assetName || !description || !price || !creatorPublicKey || !nftName || !nftDescription) {
            return res.status(400).json({ message: 'Missing required asset or NFT information.' });
        }
        
        // 1. Upload NFT Cover Image to Pinata
        console.log("Uploading NFT cover image to Pinata...");
        const coverImageForm = new FormData();
        coverImageForm.append('file', nftCoverImage.buffer, { filename: nftCoverImage.originalname, contentType: nftCoverImage.mimetype });
        coverImageForm.append('pinataMetadata', JSON.stringify({ name: `NFT Cover - ${nftCoverImage.originalname}` }));
        coverImageForm.append('pinataOptions', JSON.stringify({ cidVersion: 1 }));

        const coverImagePinataResponse = await axios.post('https://api.pinata.cloud/pinning/pinFileToIPFS', coverImageForm, {
            headers: { Authorization: `Bearer ${PINATA_JWT}`, ...coverImageForm.getHeaders() },
        });

        if (!coverImagePinataResponse.data.IpfsHash) {
            return res.status(500).json({ message: 'Pinata upload of NFT cover image failed.' });
        }
        const nftCoverImageCid = coverImagePinataResponse.data.IpfsHash;
        console.log(`✅ NFT Cover Image uploaded. CID: ${nftCoverImageCid}`);

        const numericPrice = parseFloat(price);
        if (isNaN(numericPrice) || numericPrice <= 0) return res.status(400).json({ message: 'Invalid price.' });

        // 2. Encrypt and upload content file to Pinata
        console.log("Encrypting and uploading content file...");
        const aesKey = generateAesKey();
        const encryptedBuffer = encryptBuffer(contentFile.buffer, aesKey);
        const contentFileForm = new FormData();
        contentFileForm.append('file', encryptedBuffer, { filename: `encrypted-${contentFile.originalname}`, contentType: contentFile.mimetype });
        contentFileForm.append('pinataMetadata', JSON.stringify({ name: `Encrypted - ${assetName} - ${contentFile.originalname}` }));
        contentFileForm.append('pinataOptions', JSON.stringify({ cidVersion: 1 }));

        const contentPinataResponse = await axios.post('https://api.pinata.cloud/pinning/pinFileToIPFS', contentFileForm, {
            headers: { Authorization: `Bearer ${PINATA_JWT}`, ...contentFileForm.getHeaders() },
        });

        if (!contentPinataResponse.data.IpfsHash) {
            return res.status(500).json({ message: 'Pinata upload of content file failed.' });
        }
        const encryptedContentCid = contentPinataResponse.data.IpfsHash;
        const base64AesKey = aesKey.toString('base64');
        console.log(`✅ Encrypted Content File uploaded. CID: ${encryptedContentCid}`);

        // Calculate content file hash and pages
        const contentFileHash = calculateSha256(contentFile.buffer);
        const contentFileSize = contentFile.buffer.length;
        const contentPages = await getPdfPageCount(contentFile.buffer, contentFile.mimetype);

        // 3. Create Metaplex NFT Metadata JSON
        console.log("Creating Metaplex NFT metadata JSON...");
        const metaplexMetadata = {
            name: nftName,
            symbol: "DIGIS",
            description: nftDescription,
            image: `https://gateway.pinata.cloud/ipfs/${nftCoverImageCid}`,
            properties: {
                files: [
                    {
                        uri: `ipfs://${encryptedContentCid}`,
                        type: contentFile.mimetype,
                        cdn: true
                    }
                ],
                category: "digital_content",
                attributes: [
                    { trait_type: "Content Type", value: contentFile.mimetype },
                    { trait_type: "File Size (Bytes)", value: contentFileSize.toString() },
                    { trait_type: "Content Hash (SHA256)", value: contentFileHash },
                    { trait_type: "Original Filename", value: contentFile.originalname },
                    ...(contentPages > 0 ? [{ trait_type: "Pages", value: contentPages.toString() }] : []),
                ],
                creators: [
                    {
                        address: creatorPublicKey,
                        share: 100
                    }
                ]
            }
        };

        // 4. Upload Metaplex NFT Metadata JSON to Pinata
        console.log("Uploading Metaplex metadata JSON to Pinata...");
        const metadataForm = new FormData();
        metadataForm.append('file', Buffer.from(JSON.stringify(metaplexMetadata)), {
            filename: 'metadata.json',
            contentType: 'application/json'
        });
        metadataForm.append('pinataMetadata', JSON.stringify({ name: `${nftName} - Metadata` }));
        metadataForm.append('pinataOptions', JSON.stringify({ cidVersion: 1 }));

        const metadataPinataResponse = await axios.post('https://api.pinata.cloud/pinning/pinFileToIPFS', metadataForm, {
            headers: { Authorization: `Bearer ${PINATA_JWT}`, ...metadataForm.getHeaders() },
        });

        if (!metadataPinataResponse.data.IpfsHash) {
            return res.status(500).json({ message: 'Pinata upload of NFT metadata failed.' });
        }
        const nftMetadataCid = metadataPinataResponse.data.IpfsHash;
        const nftMetadataIpfsUri = `ipfs://${nftMetadataCid}`;
        console.log(`✅ Metaplex NFT Metadata uploaded. CID: ${nftMetadataCid}`);

        // 5. Call Solana function to mint NFT
        const { nftMintAccountAddress: mintAddress, nftMintSignature: solanaTxId } = await mintMetaplexNft(
            nftName,
            "DIGIS",
            nftMetadataIpfsUri
        );
        console.log(`✅ NFT Minted on Solana. Mint Address: ${mintAddress}, Signature: ${solanaTxId}`);

        // 6. Store listing information
        const newListing = {
            id: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(),
            assetName,
            description,
            price: numericPrice,
            creatorPublicKey,
            encryptedContentCid,
            encryptedAesKeyBase64: base64AesKey,
            uploadTimestamp: Date.now(),
            filename: contentFile.originalname,
            contentFileHash,
            contentFileSize,
            contentPages,
            nftName,
            nftDescription,
            nftCoverImageCid,
            nftMetadataCid,
            nftMetadataIpfsUri,
            mintedNftAccount: mintAddress,
            solanaTxId,
        };

        const listings = await readListings();
        listings.push(newListing);
        await writeListings(listings);
        console.log(`✅ New asset and NFT listed by ${creatorPublicKey}: ${assetName}, NFT: ${nftName}, CID: ${encryptedContentCid}`);

        res.status(201).json({
            message: 'Asset and NFT listed successfully!',
            assetId: newListing.id,
            encryptedContentCid: encryptedContentCid,
            nftMetadataIpfsUri: nftMetadataIpfsUri,
            mintAddress: mintAddress,
            solanaTxId: solanaTxId
        });

    } catch (err) {
        console.error('❌ Error in /api/creator/upload route:', err.message);
        if (process.env.NODE_ENV === 'development') console.error(err.stack);
        res.status(500).json({ message: `Failed to list asset: ${err.message}`, error: process.env.NODE_ENV === 'development' ? err.stack : 'Internal server error' });
    }
});

// Get all public listings
app.get('/api/listings', async (req, res) => {
    try {
        const listings = await readListings();
        const publicListings = listings.map(({ encryptedAesKeyBase64, ...publicData }) => publicData);
        res.status(200).json(publicListings);
    } catch (err) {
        console.error('❌ Error in /api/listings route:', err);
        res.status(500).json({ message: `Failed to fetch listings: ${err.message}`, error: process.env.NODE_ENV === 'development' ? err.stack : 'Internal server error' });
    }
});

// Finalize purchase route
app.post('/api/purchase/finalize', async (req, res) => {
    try {
        console.log("[Server.js] Received /api/purchase/finalize request. Body:", req.body);
        const { buyerPublicKey, assetCid, solPaymentTransactionSignature } = req.body;
        if (!buyerPublicKey || !assetCid || !solPaymentTransactionSignature) {
            return res.status(400).json({ message: 'Missing required fields.' });
        }
        console.log(`[Server.js] Finalizing purchase for asset ${assetCid} by buyer ${buyerPublicKey}.`);
        const listings = await readListings();
        const listing = listings.find(l => l.encryptedContentCid === assetCid || l.ipfsCid === assetCid);
        if (!listing) return res.status(404).json({ message: `Asset with CID ${assetCid} not found.` });

        const {
            encryptedAesKeyBase64,
            creatorPublicKey: actualCreatorPublicKey,
            price: assetPriceSol,
            filename: assetFilename,
            mintedNftAccount
        } = listing;

        if (!encryptedAesKeyBase64 || !actualCreatorPublicKey || assetPriceSol == null || !mintedNftAccount) {
            return res.status(500).json({ message: "Listing data incomplete for purchase finalization."});
        }
        const encryptedAesKeyBytes = Buffer.from(encryptedAesKeyBase64, 'base64');
        if (encryptedAesKeyBytes.length !== 32) {
            return res.status(500).json({ message: "Stored AES key format incorrect in listing."});
        }

        const finalizationResult = await finalizeAccessAndTransferNft(
            buyerPublicKey,
            actualCreatorPublicKey,
            assetCid,
            encryptedAesKeyBytes,
            assetPriceSol,
            mintedNftAccount
        );

        console.log("[Server.js] ✅ Purchase finalized on-chain, NFT transferred, and access granted.");
        res.status(200).json({
            message: `Purchase finalized for ${assetFilename}! Download enabled.`,
            aesKey: encryptedAesKeyBase64,
            nftTransferSignature: finalizationResult.nftTransferSignature,
            buyAccessSignature: finalizationResult.buyAccessSignature,
            cid: assetCid,
            filename: assetFilename,
            mintedNftAccount: mintedNftAccount
        });
    } catch (err) {
        console.error('❌ Error in /api/purchase/finalize route:', err);
        res.status(500).json({ message: `Failed to finalize purchase: ${err.message}`, error: process.env.NODE_ENV === 'development' ? err.stack : 'Internal server error' });
    }
});

// Delete a listing
app.delete('/api/listings/:listingId', async (req, res) => {
    try {
        const { listingId } = req.params;
        const { creatorPublicKey } = req.body;
        if (!listingId || !creatorPublicKey) {
            return res.status(400).json({ message: 'Missing listingId or creatorPublicKey for deletion.' });
        }
        console.log(`[Server.js] Attempting to delete listing ID: ${listingId} by: ${creatorPublicKey}`);
        let listings = await readListings();
        const listingIndex = listings.findIndex(l => l.id === listingId);
        if (listingIndex === -1) return res.status(404).json({ message: `Listing ID ${listingId} not found.` });
        const listingToDelete = listings[listingIndex];
        if (listingToDelete.creatorPublicKey !== creatorPublicKey) {
            return res.status(403).json({ message: 'Unauthorized: You can only delete your own listings.' });
        }
        listings.splice(listingIndex, 1);
        await writeListings(listings);
        console.log(`[Server.js] ✅ Listing "${listingToDelete.assetName}" deleted by ${creatorPublicKey}`);
        res.status(200).json({ message: `Listing "${listingToDelete.assetName}" deleted successfully.` });
    } catch (err) {
        console.error('❌ Error in DELETE /api/listings/:listingId route:', err);
        res.status(500).json({ message: `Failed to delete listing: ${err.message}`, error: process.env.NODE_ENV === 'development' ? err.stack : 'Internal server error' });
    }
});

// Legacy /upload route
app.post('/upload', upload.single('file'), async (req, res) => {
    try {
        const { buyerPublicKey } = req.body;
        if (!req.file) return res.status(400).json({ message: '(Original /upload) No file.' });
        if (!buyerPublicKey) return res.status(400).json({ message: '(Original /upload) No buyerPublicKey.' });

        const aesKey = generateAesKey();
        const encryptedBuffer = encryptBuffer(req.file.buffer, aesKey);
        const form = new FormData();
        form.append('file', encryptedBuffer, { filename: req.file.originalname, contentType: req.file.mimetype });
        form.append('pinataMetadata', JSON.stringify({ name: req.file.originalname }));
        form.append('pinataOptions', JSON.stringify({ cidVersion: 1 }));

        const pinataResp = await axios.post('https://api.pinata.cloud/pinning/pinFileToIPFS', form, { headers: { Authorization: `Bearer ${PINATA_JWT}`, ...form.getHeaders() }});
        if (!pinataResp.data.IpfsHash) return res.status(500).json({ message: '(Original /upload) Pinata fail.' });

        const ipfsCid = pinataResp.data.IpfsHash;
        const base64AesKey = aesKey.toString('base64');

        const purchaseResult = await handlePurchase(buyerPublicKey, ipfsCid, base64AesKey);

        res.status(200).json({
            message: '(Original /upload) Processed!',
            cid: ipfsCid, key: base64AesKey, filename: req.file.originalname,
            solanaResult: {
                transferSig: purchaseResult.transferSig,
                mintSig: purchaseResult.mintSig,
                customProgramTxSig: purchaseResult.customProgramTxSig,
            }
        });
    } catch (err) {
        console.error('❌ (Original /upload) Error:', err);
        res.status(500).json({ message: `(Original /upload) Fail: ${err.message}`, error: process.env.NODE_ENV === 'development' ? err.stack : 'Internal server error' });
    }
});

// Download route
app.get('/download', async (req, res) => {
    const { cid, key, filename } = req.query;
    if (!cid || !key || !filename) return res.status(400).json({ message: 'Missing params.' });
    try {
        const aesKey = Buffer.from(decodeURIComponent(key), 'base64');
        if (aesKey.length !== 32) throw new Error('Invalid key for download.');
        const gatewayUrl = `https://gateway.pinata.cloud/ipfs/${cid}`;
        const response = await fetchWithRetry(gatewayUrl);
        if (!response.ok) throw new Error(`Gateway error ${response.status} for ${cid}`);
        const encryptedBuffer = Buffer.from(await response.arrayBuffer());
        const decrypted = decryptBuffer(encryptedBuffer, aesKey);
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Content-Type', 'application/octet-stream');
        res.send(decrypted);
    } catch (err) {
        console.error('❌ Download error:', err);
        res.status(500).json({ message: `Download failed: ${err.message}`, error: process.env.NODE_ENV === 'development' ? err.stack : 'Internal server error' });
    }
});

// Server Initialization
app.listen(PORT, () => {
    console.log(`🚀 Server running at http://localhost:${PORT}`);
    try {
        initializeSigner(); // Initialize the Solana signer for the server's wallet
    } catch (e) {
        console.error("CRITICAL: Failed to initialize global signer on server startup.", e);
    }
});