import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useWallet, useConnection } from '@solana/wallet-adapter-react';
import { Link } from 'react-router-dom';
import {
    SystemProgram,
    Transaction,
    PublicKey,
    LAMPORTS_PER_SOL
} from '@solana/web3.js';

const AssetListings = () => {
  const [listings, setListings] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  
  const [isBuyingItemId, setIsBuyingItemId] = useState(null);
  const [purchaseMessage, setPurchaseMessage] = useState('');
  const [purchaseError, setPurchaseError] = useState('');
  const [purchasedItems, setPurchasedItems] = useState(new Map()); 

  const [isDeletingId, setIsDeletingId] = useState(null);
  const [deleteMessage, setDeleteMessage] = useState('');
  const [deleteError, setDeleteError] = useState('');

  const { publicKey, sendTransaction, connected } = useWallet();
  const { connection } = useConnection();

  const fetchListings = async () => {
    setIsLoading(true); 
    setError(''); 
    setPurchaseMessage(''); 
    setPurchaseError('');
    setDeleteMessage('');
    setDeleteError('');
    try {
      const response = await axios.get('http://localhost:4000/api/listings');
      const sortedListings = response.data.sort((a, b) => b.uploadTimestamp - a.uploadTimestamp);
      setListings(sortedListings);
    } catch (err) { 
      console.error("Error fetching listings:", err);
      setError(`Failed to fetch listings: ${err.response?.data?.message || err.message}`);
    }
    finally { setIsLoading(false); }
  };

  useEffect(() => {
    fetchListings();
  }, []);
  
  useEffect(() => {
    if (connected && publicKey) {
      try {
        const myPurchasesKey = `myPurchases_${publicKey.toBase58()}`;
        const storedPurchases = JSON.parse(localStorage.getItem(myPurchasesKey) || '{}');
        const newPurchasedItems = new Map();
        Object.entries(storedPurchases).forEach(([cid, data]) => newPurchasedItems.set(cid, data));
        setPurchasedItems(newPurchasedItems);
      } catch (e) { console.error("Error loading purchases from localStorage on mount:", e); }
    } else {
      setPurchasedItems(new Map());
    }
  }, [connected, publicKey]);

  const handleBuyNow = async (listing) => {
    const assetCid = listing.encryptedContentCid || listing.ipfsCid;

    if (!connected || !publicKey || !connection) { setPurchaseError('Connect wallet to purchase.'); return; }
    if (!listing || !listing.creatorPublicKey || listing.price == null || !assetCid) {
        setPurchaseError('Listing info incomplete.'); return;
    }

    setIsBuyingItemId(listing.id); 
    setPurchaseMessage(`Processing for "${listing.assetName}"...`); 
    setPurchaseError('');
    setPurchasedItems(prev => { const newMap = new Map(prev); newMap.delete(assetCid); return newMap; });
    
    let solPaymentSignature = '';
    try {
      const creatorPubkey = new PublicKey(listing.creatorPublicKey);
      const buyerPubkey = publicKey;
      const lamportsToSend = Math.round(listing.price * LAMPORTS_PER_SOL);
      
      if (lamportsToSend <= 0) throw new Error("Invalid price.");
      
      setPurchaseMessage(`Approve SOL transfer for "${listing.assetName}"...`);
      const transaction = new Transaction().add(SystemProgram.transfer({ fromPubkey: buyerPubkey, toPubkey: creatorPubkey, lamports: lamportsToSend }));
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
      transaction.recentBlockhash = blockhash; 
      transaction.feePayer = buyerPubkey;
      
      solPaymentSignature = await sendTransaction(transaction, connection);
      setPurchaseMessage(`SOL transfer for "${listing.assetName}" sent. Confirming...`);
      
      const confirmation = await connection.confirmTransaction({ signature: solPaymentSignature, blockhash, lastValidBlockHeight }, 'confirmed');
      if (confirmation.value.err) throw new Error(`SOL transfer failed: ${JSON.stringify(confirmation.value.err)}`);
      
      setPurchaseMessage(`✅ SOL paid! Finalizing purchase for "${listing.assetName}"...`);
      
      const finalizeResponse = await axios.post('http://localhost:4000/api/purchase/finalize', {
        buyerPublicKey: buyerPubkey.toBase58(), 
        assetCid: assetCid, 
        solPaymentTransactionSignature: solPaymentSignature
      });

      if (finalizeResponse.data && finalizeResponse.data.aesKey) {
        setPurchaseMessage(`✅ Purchase complete for "${listing.assetName}"! NFT transferred. Ready to download.`);
        const purchasedData = { 
            aesKey: finalizeResponse.data.aesKey, 
            filename: finalizeResponse.data.filename || listing.filename,
            cid: assetCid, 
            assetName: listing.assetName, 
            purchaseTimestamp: Date.now(),
            nftTransferSignature: finalizeResponse.data.nftTransferSignature,
            buyAccessSignature: finalizeResponse.data.buyAccessSignature,
            mintedNftAccount: finalizeResponse.data.mintedNftAccount
        };
        setPurchasedItems(prev => new Map(prev).set(assetCid, purchasedData));
        try {
          const myPurchasesKey = `myPurchases_${publicKey.toBase58()}`;
          let existingPurchases = JSON.parse(localStorage.getItem(myPurchasesKey) || '{}');
          existingPurchases[assetCid] = purchasedData;
          localStorage.setItem(myPurchasesKey, JSON.stringify(existingPurchases));
        } catch (e) { console.error("Error saving to localStorage:", e); }
      } else { throw new Error(finalizeResponse.data.message || "Backend finalization failed."); }
    } catch (err) {
      let em = err.response?.data?.message || err.message || 'Unknown purchase error.';
      if (typeof err === 'object' && err !== null && 'toString' in err) {
        const es = err.toString(); 
        if (es.includes('rejected')) em = 'Transaction rejected.';
        else if (es.includes('Non-base58')) em = `Invalid address. Problem: "${listing.creatorPublicKey}"`;
        else if (es && !err.message) em = es;
      }
      setPurchaseError(`Purchase failed: ${em}`); 
      setPurchaseMessage('');
    } finally { 
      setIsBuyingItemId(null); 
    }
  };

  const handleDeleteListing = async (listingIdToDelete, listingActualCreator) => {
    if (!connected || !publicKey) {
      setDeleteError("Please connect your wallet to delete a listing.");
      setDeleteMessage('');
      return;
    }

    if (publicKey.toBase58() !== listingActualCreator) {
      setDeleteError("Unauthorized. You can only delete your own listings.");
      setDeleteMessage('');
      return;
    }

    if (!window.confirm(`Are you sure you want to permanently delete listing "${listings.find(l=>l.id === listingIdToDelete)?.assetName || 'this asset'}"? This action cannot be undone.`)) {
        return;
    }

    setIsDeletingId(listingIdToDelete);
    setDeleteMessage(`Deleting listing...`);
    setDeleteError('');

    try {
        const response = await axios.delete(`http://localhost:4000/api/listings/${listingIdToDelete}`, {
            data: { creatorPublicKey: publicKey.toBase58() }
        });
        setDeleteMessage(response.data.message || `Listing deleted successfully.`);
        fetchListings();
    } catch (err) {
        console.error("Error deleting listing:", err.response || err);
        setDeleteError(`Failed to delete listing: ${err.response?.data?.message || err.message}`);
        setDeleteMessage('');
    } finally {
        setIsDeletingId(null);
    }
  };

  if (isLoading && listings.length === 0) { return <p>Loading listings...</p>; }
  if (error && listings.length === 0) { return <p className="message message-error">{error}</p>; }

  return (
    <>
      <button 
        onClick={fetchListings} 
        className="submit-button"
        style={{marginBottom: '25px', background: 'var(--accent-purple)'}} 
        disabled={isLoading || !!isBuyingItemId || !!isDeletingId}
      >
        {isLoading ? 'Refreshing...' : 'Refresh Listings'}
      </button>
      
      {!isBuyingItemId && !isDeletingId && purchaseMessage && <p className="message message-success">{purchaseMessage}</p>}
      {!isBuyingItemId && !isDeletingId && purchaseError && <p className="message message-error">{purchaseError}</p>}
      {!isBuyingItemId && !isDeletingId && deleteMessage && <p className="message message-success">{deleteMessage}</p>}
      {!isBuyingItemId && !isDeletingId && deleteError && <p className="message message-error">{deleteError}</p>}

      {listings.length === 0 && !isLoading && <p style={{textAlign: 'center', color: 'var(--text-secondary)'}}>No assets currently listed.</p>}
      
      <ul className="listings-grid">
        {listings.map((listing, index) => {
          const displayCid = listing.encryptedContentCid || listing.ipfsCid;
          const purchasedDetail = purchasedItems.get(displayCid);
          const isCreator = connected && publicKey && listing.creatorPublicKey === publicKey.toBase58();

          return (
            <li 
              key={listing.id} 
              className="listing-item"
              style={{ animationDelay: `${index * 0.07}s` }}
            >
              <Link to={`/asset/${listing.id}`} className="listing-clickable-area">
                {listing.nftCoverImageCid && (
                  <div className="listing-image-container" style={{
                    width: '100%',
                    height: '200px',
                    overflow: 'hidden',
                    borderRadius: '8px 8px 0 0',
                    marginBottom: '15px'
                  }}>
                    <img 
                      src={`https://gateway.pinata.cloud/ipfs/${listing.nftCoverImageCid}`} 
                      alt={listing.assetName || 'NFT Cover'}
                      className="listing-image"
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover'
                      }}
                    />
                  </div>
                )}
                <h3>{listing.assetName || 'Untitled Asset'}</h3>
                <p className="listing-description">{listing.nftDescription?.substring(0, 100) || listing.description?.substring(0, 100) || 'No description.'}{listing.description?.length > 100 ? '...' : ''}</p>
              </Link>
              <div className="listing-footer">
                <p><strong>Price:</strong> {listing.price} SOL</p>
                <div className="details-group">
                  <p><strong>Creator:</strong> <span className="creator-address" title={listing.creatorPublicKey}>{listing.creatorPublicKey?.substring(0,6)}...{listing.creatorPublicKey?.substring(listing.creatorPublicKey.length - 4)}</span></p>
                </div>
              </div>
              
              {isBuyingItemId === listing.id && purchaseMessage && <p className="message message-success" style={{fontSize: '0.85em', padding: '8px'}}>{purchaseMessage}</p>}
              {isBuyingItemId === listing.id && purchaseError && <p className="message message-error" style={{fontSize: '0.85em', padding: '8px'}}>{purchaseError}</p>}
              {isDeletingId === listing.id && deleteMessage && <p className="message message-success" style={{fontSize: '0.85em', padding: '8px'}}>{deleteMessage}</p>}
              {isDeletingId === listing.id && deleteError && <p className="message message-error" style={{fontSize: '0.85em', padding: '8px'}}>{deleteError}</p>}

              <div className="listing-actions">
                {!purchasedDetail && !isCreator && (
                  <button 
                    className="buy-button" 
                    onClick={(e) => { e.stopPropagation(); setPurchaseMessage(''); setPurchaseError(''); handleBuyNow(listing); }}
                    disabled={!connected || !!isBuyingItemId || !!isDeletingId || isLoading}
                  >
                    {isBuyingItemId === listing.id ? 'Processing...' : `Buy for ${listing.price} SOL`}
                  </button>
                )}
                {purchasedDetail && (
                  <div style={{marginTop: 'auto'}}>
                    <p className="message message-success" style={{fontSize: '0.85em', padding: '8px', marginBottom: '10px'}}>Purchased! Ready to download.</p>
                    <a className="download-link" href={`http://localhost:4000/download?cid=${encodeURIComponent(purchasedDetail.cid)}&key=${encodeURIComponent(purchasedDetail.aesKey)}&filename=${encodeURIComponent(purchasedDetail.filename)}`}
                      target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>Download File</a>
                  </div>
                )}

                {isCreator && (
                   <button
                      className="delete-button"
                      onClick={(e) => { e.stopPropagation(); handleDeleteListing(listing.id, listing.creatorPublicKey); }}
                      disabled={!!isDeletingId || (isBuyingItemId === listing.id) }
                   >
                      {isDeletingId === listing.id ? 'Deleting...' : 'Delete Listing'}
                   </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
};

export default AssetListings;