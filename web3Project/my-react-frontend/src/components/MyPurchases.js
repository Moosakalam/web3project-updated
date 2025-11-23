// src/components/MyPurchases.js
import React, { useState, useEffect } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';

// Define API_BASE_URL using environment variable
const API_BASE_URL = process.env.REACT_APP_API_URL;

const MyPurchases = () => {
  const { publicKey, connected } = useWallet();
  const [purchasedAssets, setPurchasedAssets] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (connected && publicKey) {
      setIsLoading(true);
      try {
        const myPurchasesKey = `myPurchases_${publicKey.toBase58()}`;
        const storedPurchases = JSON.parse(localStorage.getItem(myPurchasesKey) || '{}');
        // Sort by purchaseTimestamp, newest first
        const assetsArray = Object.values(storedPurchases).sort((a, b) => (b.purchaseTimestamp || 0) - (a.purchaseTimestamp || 0));
        setPurchasedAssets(assetsArray);
      } catch (e) {
        console.error("Error loading purchases from localStorage:", e);
        setPurchasedAssets([]); // Set to empty array on error
      }
      setIsLoading(false);
    } else {
      setPurchasedAssets([]); // Clear if not connected or no public key
      setIsLoading(false);
    }
  }, [connected, publicKey]);

  if (!connected) {
    return null; 
  }

  if (isLoading) {
    return <p style={{textAlign: 'center', padding: '20px'}}>Loading your purchased assets...</p>;
  }
  
  return (
    <>
      <div className="section-header">
        <h2>My Purchased Assets</h2>
      </div>
      {purchasedAssets.length === 0 ? (
        <p style={{textAlign: 'center', color: 'var(--text-secondary)'}}>You haven't purchased any assets yet from this browser, or your browser storage was cleared.</p>
      ) : (
        <ul className="listings-grid">
          {purchasedAssets.map((asset) => (
            <li key={asset.cid} className="listing-item" style={{animationDelay: '0s'}}>
              <h3>{asset.assetName || 'Purchased Asset'}</h3>
              <p><strong>IPFS CID:</strong> <span className="ipfs-cid" title={asset.cid}>{asset.cid.substring(0,10)}...</span></p>
              <p><strong>Filename:</strong> {asset.filename}</p>
              {asset.purchaseTimestamp && <p><small>Purchased: {new Date(asset.purchaseTimestamp).toLocaleString()}</small></p>}
              <div style={{marginTop: 'auto'}}>
                  {/* USE API_BASE_URL for the download link */}
                  <a 
                      className="download-link"
                      href={`${API_BASE_URL}/download?cid=${encodeURIComponent(asset.cid)}&key=${encodeURIComponent(asset.aesKey)}&filename=${encodeURIComponent(asset.filename)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                  >
                      Download File
                  </a>
              </div>
              {asset.nftMintSignature && <p style={{fontSize: '0.7em', marginTop: '10px', color: 'var(--text-secondary)'}}>NFT Mint: <span className="ipfs-cid">{asset.nftMintSignature.substring(0,10)}...</span></p>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
};

export default MyPurchases;