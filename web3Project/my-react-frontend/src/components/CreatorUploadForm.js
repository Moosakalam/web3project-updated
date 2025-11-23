import React, { useState, useEffect } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import axios from 'axios';

const CreatorUploadForm = () => {
  const { publicKey, connected } = useWallet();
  const [assetName, setAssetName] = useState('');
  const [description, setDescription] = useState('');
  const [nftName, setNftName] = useState('');
  const [nftDescription, setNftDescription] = useState('');
  const [price, setPrice] = useState('');
  const [contentFile, setContentFile] = useState(null);
  const [nftCoverImage, setNftCoverImage] = useState(null);
  const [previewNftCoverImage, setPreviewNftCoverImage] = useState(null);

  const [message, setMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    return () => {
      if (previewNftCoverImage) {
        URL.revokeObjectURL(previewNftCoverImage);
      }
    };
  }, [previewNftCoverImage]);

  const handleContentFileChange = (event) => {
    setContentFile(event.target.files[0]);
    setMessage('');
    setIsSuccess(false);
  };

  const handleNftCoverImageChange = (event) => {
    const file = event.target.files[0];
    if (file) {
      if (previewNftCoverImage) {
        URL.revokeObjectURL(previewNftCoverImage);
      }
      setNftCoverImage(file);
      setPreviewNftCoverImage(URL.createObjectURL(file));
      setMessage('');
      setIsSuccess(false);
    } else {
      if (previewNftCoverImage) {
        URL.revokeObjectURL(previewNftCoverImage);
      }
      setNftCoverImage(null);
      setPreviewNftCoverImage(null);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setIsSuccess(false);

    if (!connected || !publicKey) {
      setMessage('Please connect your wallet to upload as a creator.');
      return;
    }
    if (!assetName.trim() || !description.trim() || !nftName.trim() || !nftDescription.trim() || !price.trim() || !contentFile || !nftCoverImage) {
      setMessage('Please fill in all fields, select the content file, and upload an NFT cover image.');
      return;
    }
    const numericPrice = parseFloat(price);
    if (isNaN(numericPrice) || numericPrice <= 0) {
        setMessage('Please enter a valid positive price for the asset.');
        return;
    }

    setIsLoading(true);
    setMessage('Uploading asset and preparing NFT... This may take a moment.');

    const formData = new FormData();
    formData.append('assetName', assetName);
    formData.append('description', description);
    formData.append('nftName', nftName);
    formData.append('nftDescription', nftDescription);
    formData.append('price', price);
    formData.append('creatorPublicKey', publicKey.toBase58());
    formData.append('contentFile', contentFile);
    formData.append('nftCoverImage', nftCoverImage);

    try {
      const response = await axios.post('http://localhost:4000/api/creator/upload', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      setMessage(`Success: ${response.data.message} (Asset ID: ${response.data.assetId}, Content CID: ${response.data.encryptedContentCid}, NFT Mint: ${response.data.mintAddress})`);
      setIsSuccess(true);
      
      setAssetName('');
      setDescription('');
      setNftName('');
      setNftDescription('');
      setPrice('');
      setContentFile(null);
      setNftCoverImage(null);
      if (previewNftCoverImage) {
        URL.revokeObjectURL(previewNftCoverImage);
      }
      setPreviewNftCoverImage(null); 

      if (event.target.elements.contentFile) {
        event.target.elements.contentFile.value = '';
      }
      if (event.target.elements.nftCoverImageInput) {
        event.target.elements.nftCoverImageInput.value = '';
      }

    } catch (error) {
      console.error('Error uploading asset:', error.response?.data || error);
      setMessage(`Error: ${error.response?.data?.message || error.message || 'An unknown error occurred.'}`);
      setIsSuccess(false);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="upload-form modern-form">
      <h3>Upload New Digital Asset & Define its NFT</h3>

      <div className="form-group">
        <label htmlFor="assetName" className="form-label">Asset Name:</label>
        <input
          type="text"
          id="assetName"
          className="form-control"
          value={assetName}
          onChange={(e) => setAssetName(e.target.value)}
          disabled={isLoading}
          required
        />
        <small className="form-text text-muted">A general name for the digital content itself (e.g., "My Awesome E-book").</small>
      </div>

      <div className="form-group">
        <label htmlFor="description" className="form-label">Asset Description:</label>
        <textarea
          id="description"
          className="form-control"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows="3"
          disabled={isLoading}
          required
        />
        <small className="form-text text-muted">A general description of the content being sold.</small>
      </div>

      <div className="form-group">
        <label htmlFor="nftName" className="form-label">NFT Name:</label>
        <input
          type="text"
          id="nftName"
          className="form-control"
          value={nftName}
          onChange={(e) => setNftName(e.target.value)}
          disabled={isLoading}
          required
        />
        <small className="form-text text-muted">The specific name for the NFT that represents this asset.</small>
      </div>

      <div className="form-group">
        <label htmlFor="nftDescription" className="form-label">NFT Description:</label>
        <textarea
          id="nftDescription"
          className="form-control"
          value={nftDescription}
          onChange={(e) => setNftDescription(e.target.value)}
          rows="3"
          disabled={isLoading}
          required
        />
        <small className="form-text text-muted">The description that will appear in the NFT's metadata.</small>
      </div>

      <div className="form-group">
        <label htmlFor="price" className="form-label">Price (in SOL):</label>
        <input
          type="number"
          id="price"
          className="form-control"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          step="0.001"
          min="0.001"
          disabled={isLoading}
          required
        />
      </div>

      <div className="form-group">
        <label htmlFor="nftCoverImageInput" className="form-label">NFT Cover Image:</label>
        <input
          type="file"
          id="nftCoverImageInput"
          className="form-control"
          accept="image/*"
          onChange={handleNftCoverImageChange}
          disabled={isLoading}
          required
        />
        <small className="form-text text-muted">Upload an image that will represent your NFT on marketplaces.</small>
        {previewNftCoverImage && (
          <div className="image-preview-container">
            <img src={previewNftCoverImage} alt="NFT Cover Preview" className="image-preview" />
          </div>
        )}
      </div>

      <div className="form-group">
        <label htmlFor="contentFile" className="form-label">Digital Content File (e.g., PDF, Video):</label>
        <input
          type="file"
          id="contentFile"
          className="form-control"
          onChange={handleContentFileChange}
          disabled={isLoading}
          required
        />
        <small className="form-text text-muted">The actual file (e.g., eBook, software) users will gain access to.</small>
      </div>

      <button type="submit" className="submit-button" disabled={isLoading || !contentFile || !nftCoverImage}>
        {isLoading ? 'Uploading...' : 'List Asset & Mint NFT'}
      </button>

      {message && (
        <p className={`message ${isSuccess ? 'message-success' : 'message-error'}`}>
          {message}
        </p>
      )}
    </form>
  );
};

export default CreatorUploadForm;