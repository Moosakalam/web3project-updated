import React from 'react';
// You might want to create a simple CSS file for this page or use existing App.css classes

const HowToUsePage = () => {
  return (
    <div className="how-to-use-container content-section"> {/* Use .content-section for similar styling */}
      <div className="section-header">
        <h2>Welcome to DigitalVault! - How to Use This Platform</h2>
      </div>
      
      <p>Hello! Welcome to DigitalVault, your new platform for securely listing and accessing exclusive digital content.</p>
      <p>DigitalVault uses the power of the Solana blockchain and IPFS to ensure that digital assets are stored securely and that access can be verified. When you purchase access to content, you'll also receive a unique NFT as your proof of purchase.</p>
      <p>This guide will walk you through how to use the platform as a Content Creator and as a Buyer.</p>

      <hr className="section-divider" />

      <h3>1. Getting Started (For All Users)</h3>
      <p>Before you begin, you'll need a couple of things:</p>
      <ul>
        <li>
          <strong>A Solana-Compatible Wallet:</strong> To interact with DigitalVault, you need a Solana browser wallet extension. We recommend using:
          <ul>
            <li>Phantom</li>
            <li>Solflare</li>
          </ul>
          Make sure your wallet is installed in your browser and you have an account set up.
        </li>
        <li>
          <strong>Connect to Devnet:</strong> This platform currently operates on the Solana Devnet. This is a test network where you can use free "fake" SOL for transactions. Please ensure your wallet is set to the "Devnet" network. You can usually change this in your wallet's settings.
        </li>
        <li>
          <strong>Get Some Devnet SOL:</strong> You'll need a little Devnet SOL in your wallet to pay for small transaction fees (also known as "gas fees"). You can get free Devnet SOL from a "Solana Faucet" – search online for "Solana Devnet Faucet" (e.g., from Sol Faucet or others).
        </li>
      </ul>

      <h4>Connecting Your Wallet to DigitalVault:</h4>
      <ol>
        <li>On the DigitalVault website, look for the "Connect Wallet" button (usually in the top right corner). <br /><em>(Imagine a screenshot here showing the "Connect Wallet" button)</em></li>
        <li>Click it. A pop-up will appear from your wallet extension (e.g., Phantom) asking you to choose a wallet and approve the connection.</li>
        <li>Select your wallet and the account you wish to use, then approve the connection.</li>
        <li>Once connected, the button should change to show your wallet address (or part of it), and you'll see your connected status on the page. <br /><em>(Imagine a screenshot here showing the connected state with the wallet address)</em></li>
      </ol>

      <hr className="section-divider" />

      <h3>2. For Creators: Listing Your Digital Asset</h3>
      <p>As a creator, you can encrypt your digital files, upload them securely, and list them for others to purchase access to.</p>
      
      <h4>Navigate to the "List Your Digital Asset" Section:</h4>
      <p>Once your wallet is connected, you'll find a form usually titled "List Your Digital Asset" or similar on the main page. <br /><em>(Imagine a screenshot of the Creator Upload Form section)</em></p>
      
      <h4>Fill Out the Asset Details:</h4>
      <ul>
        <li><strong>Asset Name:</strong> Give your content a clear and concise title (e.g., "My Exclusive Guide to Solana Staking").</li>
        <li><strong>Description:</strong> Provide a brief summary of what your digital asset is about.</li>
        <li><strong>Price (in SOL):</strong> Set the price in SOL that buyers will pay to access your content (e.g., 0.1, 0.05).</li>
        <li><strong>Asset File:</strong> Click "Choose File" to select the digital file (e.g., PDF, image, document) from your computer that you want to list.
            <ul><li><em>Security Note: When you upload, your file will be encrypted on our server before being stored on IPFS. Only users who purchase access will receive the key to decrypt it.</em></li></ul>
        </li>
      </ul>

      <h4>Submit Your Listing:</h4>
      <ol>
        <li>Click the "List My Asset" button.</li>
        <li>Your browser will interact with our backend. Please wait for the process to complete.</li>
        <li>You'll see messages like "Uploading asset..."</li>
        <li>On success, you'll receive a confirmation message, often including an Asset ID and the IPFS CID for your encrypted file.</li>
      </ol>

      <h4>Managing Your Listings (Deleting):</h4>
      <ul>
        <li>Your newly listed asset will appear in the "Explore Digital Assets" section.</li>
        <li>If you are connected with the same wallet you used to create the listing, you will see a "Delete My Listing" button next to your asset(s). <br /><em>(Imagine a screenshot highlighting the "Delete My Listing" button on a listing card)</em></li>
        <li>Clicking this button will ask for confirmation. If you confirm, your listing will be removed from the platform's visible offerings.</li>
        <li><em>Note: This removes the listing from being purchasable. The encrypted file might still exist on IPFS for a period.</em></li>
      </ul>

      <hr className="section-divider" />

      <h3>3. For Buyers: Exploring and Purchasing Access to Content</h3>
      <p>As a buyer, you can browse available digital assets and purchase access, receiving an NFT as proof.</p>

      <h4>Explore Digital Assets:</h4>
      <ul>
        <li>Navigate to the "Explore Digital Assets" or "Marketplace" section on the main page.</li>
        <li>Here you'll see a list of all assets currently listed by creators.</li>
        <li>Click "Refresh Listings" if you want to ensure you have the latest list. <br /><em>(Imagine a screenshot of the Asset Listings grid)</em></li>
      </ul>

      <h4>Purchasing an Asset:</h4>
      <ol>
        <li><strong>Connect Your Wallet:</strong> Make sure your Solana wallet is connected and set to Devnet with some Devnet SOL.</li>
        <li><strong>Choose an Asset:</strong> Find an asset you're interested in from the list.</li>
        <li><strong>Click "Buy for X SOL":</strong> Each asset will have a buy button showing its price. <br /><em>(Imagine a screenshot highlighting a "Buy Now" button)</em></li>
        <li><strong>Approve SOL Transfer:</strong> Your wallet (e.g., Phantom) will pop up and ask you to approve a transaction. This transaction sends SOL from your wallet directly to the creator's wallet. Review and approve.</li>
        <li><strong>Finalization:</strong> The app will show messages like "SOL transfer sent. Confirming..." and then "Finalizing purchase..." During this time, our backend is minting a unique "Purchase Proof NFT" to your wallet and recording your access on the Solana blockchain.</li>
        <li><strong>Purchase Complete & Access Granted:</strong> You'll see a success message like "Purchase complete! NFT minted. Content ready for download." The "Buy Now" button for that asset should change, or a "Download File" link will appear in the "My Purchased Assets" section. The decryption key for the content is now available to your browser session.</li>
      </ol>

      <h4>Accessing Your Purchased Content (The "My Purchased Assets" Section):</h4>
      <ul>
        <li>After connecting your wallet, look for a section titled "My Purchased Assets" on the main page.</li>
        <li>This section lists assets you've successfully purchased in the current browser (using this wallet) by retrieving information from your browser's local storage.</li>
        <li>Each item will have a "Download File" link. <br /><em>(Imagine a screenshot of the "My Purchased Assets" section)</em></li>
      </ul>

      <h4>Downloading Your File:</h4>
      <ul>
        <li>Click the "Download File" link for a purchased asset.</li>
        <li>Your browser will download the original, decrypted file.</li>
      </ul>

      <hr className="section-divider" />

      <h3>4. Important Notes & Tips</h3>
      <ul>
        <li><strong>Devnet Only:</strong> All transactions are on the Solana Devnet (test network). No real money is involved.</li>
        <li><strong>Transaction Approval:</strong> Always review transaction details in your wallet before approving.</li>
        <li><strong>AES Decryption Keys:</strong> When you purchase, the decryption key is provided to your browser session by our server to enable download. The "My Purchased Assets" list relies on your browser's local storage to remember these. Clearing your browser data might clear this list for that browser.</li>
        <li><strong>Your NFT Proof:</strong> The "Purchase Proof NFT" minted to your wallet is your on-chain verification. View it in your wallet's "Collectibles" or "NFTs" tab, or on an explorer like Solscan (Devnet).</li>
        <li><strong>NFT Image Display:</strong> Wallets/explorers might take time to display images for new NFTs due to caching. Check again later or view on Solscan if it doesn't appear immediately in your wallet.</li>
      </ul>

      <hr className="section-divider" />

      <h3>5. Basic Troubleshooting</h3>
      <ul>
        <li><strong>Wallet Not Connecting?</strong> Ensure your wallet extension is installed and unlocked. Try refreshing the page.</li>
        <li><strong>Transaction Failing?</strong> Ensure enough Devnet SOL for any price and network fees. Ensure your wallet is on Devnet. Check for error messages.</li>
      </ul>

      <hr className="section-divider" />
      <p>We hope you enjoy using DigitalVault!</p>
      {/* (Placeholder for real support info) */}
    </div>
  );
};

export default HowToUsePage;