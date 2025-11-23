import React, { useState, useEffect } from 'react';
import { useParams, Link as RouterLink, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useWallet, useConnection } from '@solana/wallet-adapter-react';
import {
    SystemProgram,
    Transaction,
    PublicKey,
    LAMPORTS_PER_SOL
} from '@solana/web3.js';

const AssetDetailPage = () => {
    const { assetId } = useParams();
    const navigate = useNavigate();
    const [asset, setAsset] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState('');

    const { publicKey, sendTransaction, connected } = useWallet();
    const { connection } = useConnection();
    const [isBuying, setIsBuying] = useState(false);
    const [purchaseMessage, setPurchaseMessage] = useState('');
    const [purchaseError, setPurchaseError] = useState('');
    const [isPurchased, setIsPurchased] = useState(false);
    const [purchasedData, setPurchasedData] = useState(null);

    const [isDeleting, setIsDeleting] = useState(false);
    const [deleteMessage, setDeleteMessage] = useState('');
    const [deleteError, setDeleteError] = useState('');

    useEffect(() => {
        const fetchAsset = async () => {
            setIsLoading(true);
            setError('');
            try {
                const response = await axios.get('http://localhost:4000/api/listings');
                const foundAsset = response.data.find(item => item.id === assetId);
                if (foundAsset) {
                    setAsset(foundAsset);
                    if (connected && publicKey) {
                        const myPurchasesKey = `myPurchases_${publicKey.toBase58()}`;
                        const storedPurchases = JSON.parse(localStorage.getItem(myPurchasesKey) || '{}');
                        const assetCid = foundAsset.encryptedContentCid || foundAsset.ipfsCid;
                        if (storedPurchases[assetCid]) {
                            setIsPurchased(true);
                            setPurchasedData(storedPurchases[assetCid]);
                        }
                    }
                } else {
                    setError('Asset not found.');
                }
            } catch (err) {
                console.error("Error fetching asset details:", err);
                setError(`Failed to fetch asset details: ${err.response?.data?.message || err.message}`);
            } finally {
                setIsLoading(false);
            }
        };

        if (assetId) {
            fetchAsset();
        }
    }, [assetId, connected, publicKey]);

    const handleBuyNow = async () => {
        const assetCid = asset.encryptedContentCid || asset.ipfsCid;
        if (!connected || !publicKey || !connection) { setPurchaseError('Connect wallet to purchase.'); return; }
        if (!asset || !asset.creatorPublicKey || asset.price == null || !assetCid) {
            setPurchaseError('Listing info incomplete.'); return;
        }

        setIsBuying(true);
        setPurchaseMessage(`Processing for "${asset.assetName}"...`);
        setPurchaseError('');

        let solPaymentSignature = '';
        try {
            const creatorPubkey = new PublicKey(asset.creatorPublicKey);
            const buyerPubkey = publicKey;
            const lamportsToSend = Math.round(asset.price * LAMPORTS_PER_SOL);
            
            if (lamportsToSend <= 0) throw new Error("Invalid price.");
            
            setPurchaseMessage(`Approve SOL transfer for "${asset.assetName}"...`);
            const transaction = new Transaction().add(SystemProgram.transfer({ fromPubkey: buyerPubkey, toPubkey: creatorPubkey, lamports: lamportsToSend }));
            const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
            transaction.recentBlockhash = blockhash;
            transaction.feePayer = buyerPubkey;
            
            solPaymentSignature = await sendTransaction(transaction, connection);
            setPurchaseMessage(`SOL transfer for "${asset.assetName}" sent. Confirming...`);
            
            const confirmation = await connection.confirmTransaction({ signature: solPaymentSignature, blockhash, lastValidBlockHeight }, 'confirmed');
            if (confirmation.value.err) throw new Error(`SOL transfer failed: ${JSON.stringify(confirmation.value.err)}`);
            
            setPurchaseMessage(`✅ SOL paid! Finalizing purchase for "${asset.assetName}"...`);
            
            const finalizeResponse = await axios.post('http://localhost:4000/api/purchase/finalize', {
                buyerPublicKey: buyerPubkey.toBase58(),
                assetCid: assetCid,
                solPaymentTransactionSignature: solPaymentSignature
            });

            if (finalizeResponse.data && finalizeResponse.data.aesKey) {
                setPurchaseMessage(`✅ Purchase complete! NFT transferred. Ready to download.`);
                const newPurchaseData = { 
                    aesKey: finalizeResponse.data.aesKey, 
                    filename: finalizeResponse.data.filename || asset.filename,
                    cid: assetCid, 
                    assetName: asset.assetName, 
                    purchaseTimestamp: Date.now(),
                    nftTransferSignature: finalizeResponse.data.nftTransferSignature,
                    buyAccessSignature: finalizeResponse.data.buyAccessSignature,
                    mintedNftAccount: finalizeResponse.data.mintedNftAccount
                };
                
                setIsPurchased(true);
                setPurchasedData(newPurchaseData);

                try {
                    const myPurchasesKey = `myPurchases_${publicKey.toBase58()}`;
                    let existingPurchases = JSON.parse(localStorage.getItem(myPurchasesKey) || '{}');
                    existingPurchases[assetCid] = newPurchaseData;
                    localStorage.setItem(myPurchasesKey, JSON.stringify(existingPurchases));
                } catch (e) { console.error("Error saving to localStorage:", e); }
            } else { throw new Error(finalizeResponse.data.message || "Backend finalization failed."); }
        } catch (err) {
            let em = err.response?.data?.message || err.message || 'Unknown purchase error.';
            if (typeof err === 'object' && err !== null && 'toString' in err) {
                const es = err.toString(); 
                if (es.includes('rejected')) em = 'Transaction rejected.';
                else if (es.includes('Non-base58')) em = `Invalid address. Problem: "${asset.creatorPublicKey}"`;
                else if (es && !err.message) em = es;
            }
            setPurchaseError(`Purchase failed: ${em}`); 
            setPurchaseMessage('');
        } finally { 
            setIsBuying(false); 
        }
    };

    const handleDeleteListing = async () => {
        if (!connected || !publicKey) {
          setDeleteError("Please connect your wallet to delete a listing.");
          return;
        }
    
        if (publicKey.toBase58() !== asset.creatorPublicKey) {
          setDeleteError("Unauthorized. You can only delete your own listings.");
          return;
        }
    
        if (!window.confirm(`Are you sure you want to permanently delete "${asset.assetName}"? This action cannot be undone.`)) {
            return;
        }
    
        setIsDeleting(true);
        setDeleteMessage(`Deleting listing...`);
        setDeleteError('');
    
        try {
            const response = await axios.delete(`http://localhost:4000/api/listings/${asset.id}`, {
                data: { creatorPublicKey: publicKey.toBase58() }
            });
            setDeleteMessage(response.data.message || `Listing deleted successfully. Redirecting...`);
            setTimeout(() => {
                navigate('/');
            }, 2000);
        } catch (err) {
            console.error("Error deleting listing:", err.response || err);
            setDeleteError(`Failed to delete listing: ${err.response?.data?.message || err.message}`);
            setDeleteMessage('');
        } finally {
            setIsDeleting(false);
        }
      };

    if (isLoading) {
        return <p>Loading asset details...</p>;
    }

    if (error) {
        return (
            <div>
                <p className="message message-error">{error}</p>
                <RouterLink to="/" className="back-button">← Back to Listings</RouterLink>
            </div>
        );
    }

    if (!asset) {
        return null;
    }
    
    const displayCid = asset.encryptedContentCid || asset.ipfsCid;
    const isCreator = connected && publicKey && asset.creatorPublicKey === publicKey.toBase58();

    return (
        <div className="asset-detail-container">
            <RouterLink to="/" className="back-button">← Back to Listings</RouterLink>
            <div className="asset-detail-card">
                {asset.nftCoverImageCid && (
                    <div className="detail-image-container" style={{ maxWidth: '600px', margin: '0 auto 2rem auto', borderRadius: '12px', overflow: 'hidden' }}>
                        <img 
                            src={`https://gateway.pinata.cloud/ipfs/${asset.nftCoverImageCid}`} 
                            alt={asset.assetName || 'NFT Cover'}
                            className="detail-image"
                            style={{ width: '100%', height: 'auto', display: 'block' }}
                        />
                    </div>
                )}
                <div className="detail-content">
                    <h2 className="detail-title">{asset.assetName || 'Untitled Asset'}</h2>
                    <p className="detail-price">{asset.price ? `${asset.price} SOL` : 'Price not available'}</p>
                    
                    <div className="detail-actions">
                        {!isPurchased && !isCreator && (
                            <button
                                className="buy-button"
                                onClick={handleBuyNow}
                                disabled={!connected || isBuying || isDeleting}
                            >
                                {isBuying ? 'Processing...' : `Buy for ${asset.price} SOL`}
                            </button>
                        )}
                        {isPurchased && purchasedData && (
                            <div>
                                <p className="message message-success">Purchased! Ready to download.</p>
                                <a className="download-link" href={`http://localhost:4000/download?cid=${encodeURIComponent(purchasedData.cid)}&key=${encodeURIComponent(purchasedData.aesKey)}&filename=${encodeURIComponent(purchasedData.filename)}`}
                                    target="_blank" rel="noopener noreferrer">Download File</a>
                            </div>
                        )}
                        {isCreator && (
                            <button
                                className="delete-button"
                                onClick={handleDeleteListing}
                                disabled={isDeleting}
                            >
                                {isDeleting ? 'Deleting...' : 'Delete This Listing'}
                            </button>
                        )}
                    </div>
                    {purchaseMessage && <p className="message message-success">{purchaseMessage}</p>}
                    {purchaseError && <p className="message message-error">{purchaseError}</p>}
                    {deleteMessage && <p className="message message-success">{deleteMessage}</p>}
                    {deleteError && <p className="message message-error">{deleteError}</p>}
                    
                    <div className="detail-section">
                        <h4>Asset Description</h4>
                        <p>{asset.description || 'No description provided.'}</p>
                    </div>

                    <div className="detail-section">
                        <h4>NFT Details</h4>
                        <p><strong>NFT Name:</strong> {asset.nftName || 'N/A'}</p>
                        <p><strong>NFT Description:</strong> {asset.nftDescription || 'No description.'}</p>
                        {asset.mintedNftAccount ? (
                            <p><strong>Mint Address:</strong> <a href={`https://solscan.io/token/${asset.mintedNftAccount}?cluster=devnet`} target="_blank" rel="noopener noreferrer">{asset.mintedNftAccount}</a></p>
                        ) : (
                            <p><strong>Mint Address:</strong> N/A</p>
                        )}
                    </div>

                    <div className="detail-section">
                        <h4>Provenance</h4>
                        <p><strong>Creator:</strong> {asset.creatorPublicKey ? <a href={`https://solscan.io/account/${asset.creatorPublicKey}?cluster=devnet`} target="_blank" rel="noopener noreferrer">{asset.creatorPublicKey}</a> : 'N/A'}</p>
                        <p><strong>Content CID:</strong> {displayCid ? <a href={`https://gateway.pinata.cloud/ipfs/${displayCid}`} target="_blank" rel="noopener noreferrer">{displayCid}</a> : 'N/A'}</p>
                        {asset.nftMetadataCid && <p><strong>Metadata CID:</strong> <a href={`https://gateway.pinata.cloud/ipfs/${asset.nftMetadataCid}`} target="_blank" rel="noopener noreferrer">{asset.nftMetadataCid}</a></p>}
                        <p><strong>Original Filename:</strong> {asset.filename || 'N/A'}</p>
                        <p><strong>Uploaded:</strong> {asset.uploadTimestamp ? new Date(asset.uploadTimestamp).toLocaleString() : 'N/A'}</p>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AssetDetailPage;