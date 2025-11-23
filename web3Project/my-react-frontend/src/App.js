// src/App.js
import React from 'react';
import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { WalletAdapterNetwork } from '@solana/wallet-adapter-base';
import { ConnectionProvider, WalletProvider, useWallet } from '@solana/wallet-adapter-react';
import { WalletModalProvider, WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { SolflareWalletAdapter, PhantomWalletAdapter } from '@solana/wallet-adapter-wallets';
import { clusterApiUrl } from '@solana/web3.js';
import CreatorUploadForm from './components/CreatorUploadForm';
import AssetListings from './components/AssetListings';
import AssetDetailPage from './components/AssetDetailPage';
import MyPurchases from './components/MyPurchases';
import HowToUsePage from './components/HowToUsePage';
import ParticlesBackground from './components/ParticlesBackground';
import WhitepaperPage from './components/WhitepaperPage';
import './App.css';
import '@solana/wallet-adapter-react-ui/styles.css';

// --- Main Layout Component ---
const MainLayout = ({ children }) => {
  const { publicKey, connected } = useWallet();

  return (
    <div className="app-container">
      <ParticlesBackground />
      <div className="floating-elements-bg">
        <div className="floating-orb orb1"></div>
        <div className="floating-orb orb2"></div>
        <div className="floating-orb orb3"></div>
        <div className="floating-orb orb4"></div>
      </div>
      <header className="app-header-sticky">
        <div className="logo-container">
          <Link to="/" style={{textDecoration: 'none'}}><h1>DigitalVault</h1></Link>
        </div>
        <nav className="main-nav">
          <Link to="/">Home</Link>
          <Link to="/how-to-use">How to Use</Link>
          <Link to="/whitepaper">Whitepaper</Link>
        </nav>
        <div className="wallet-button-container-main">
          <WalletMultiButton />
        </div>
      </header>
      <main className="main-content">
        {connected && publicKey && (
          <div className="wallet-info-banner">
            <p>Wallet Connected: <span className="wallet-address-display">{publicKey.toBase58()}</span></p>
          </div>
        )}
        {children}
      </main>
      <footer className="app-footer">
        <p>&copy; {new Date().getFullYear()} DigitalVault Access Platform. Powered by Solana.</p>
      </footer>
    </div>
  );
};

// --- Home Page Component ---
const HomePage = () => {
  const { publicKey, connected } = useWallet();

  return (
    <>
      <section id="creator-zone" className="content-section">
        <div className="section-header">
          <h2>List Your Digital Asset</h2>
          <p>Securely encrypt, upload to IPFS, and create an on-chain access record for your content.</p>
        </div>
        <CreatorUploadForm />
      </section>
      <div className="section-divider"></div>
      {connected && publicKey && (
          <>
              <section id="my-purchases" className="content-section">
                  <MyPurchases />
              </section>
              <div className="section-divider"></div>
          </>
      )}
      <section id="marketplace" className="content-section">
        <div className="section-header">
          <h2>Explore Digital Assets</h2>
          <p>Browse unique digital content and acquire secure access directly from creators.</p>
        </div>
        <AssetListings />
      </section>
    </>
  );
};

// --- Main App Component with Routing ---
function App() {
  const network = WalletAdapterNetwork.Devnet;
  // CORRECTED: The dependency array is now empty because 'network' is a constant.
  const endpoint = React.useMemo(() => clusterApiUrl(network), []);
  const wallets = React.useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
            <Router>
              <Routes>
                <Route path="/" element={<MainLayout><HomePage /></MainLayout>} />
                <Route path="/how-to-use" element={<MainLayout><HowToUsePage /></MainLayout>} />
                <Route path="/whitepaper" element={<MainLayout><WhitepaperPage /></MainLayout>} />
                <Route path="/asset/:assetId" element={<MainLayout><AssetDetailPage /></MainLayout>} />
              </Routes>
            </Router>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

export default App;
