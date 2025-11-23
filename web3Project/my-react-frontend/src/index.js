// src/index.js
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css'; // You can add global resets here if needed, or keep it minimal
import App from './App';
import { WalletContextProvider } from './contexts/WalletContextProvider'; // Adjust path if needed

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <WalletContextProvider>
      <App />
    </WalletContextProvider>
  </React.StrictMode>
);