UNDER-WORK 
# 🔐 Solana-Based Secure Digital Content Distribution System

This project is an upcoming decentralized application (dApp) that enables creators to securely distribute digital content (like PDF files) on the Solana blockchain. It ensures secure access control using SOL payments, NFT ownership, and on-chain encryption key management. 

---

## 📌 Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Smart Contract](#smart-contract)
- [Frontend](#frontend)
- [Setup Instructions](#setup-instructions)
- [Usage Flow](#usage-flow)
- [Security Notes](#security-notes)
- [Future Improvements](#future-improvements)
- [License](#license)

---

## 📖 Overview

The system allows a user to:
1. Browse and purchase digital content (e.g., eBooks).
2. Pay using SOL to receive access.
3. Automatically mint an NFT as proof of purchase.
4. Access the encrypted file via IPFS.
5. Decrypt the file using a unique AES key, securely stored on-chain and accessible only to the rightful owner.

This approach ensures **ownership, access control, privacy**, and **decentralized storage**.

---

## 🚀 Features

- ✅ **SOL Payment Integration**
- ✅ **AES-256 File Encryption**
- ✅ **Encrypted AES Key Storage in PDAs**
- ✅ **NFT Minting as Proof of Ownership**
- ✅ **IPFS Integration for File Storage**
- ✅ **Phantom Wallet Login & Transaction Handling**
- ✅ **Anchor Smart Contract with PDA Access Control**
- ✅ **React Frontend with Tailwind & Framer Motion UI**

---

## 🧠 Architecture

```text
User ↔ React Frontend ↔ Express Backend ↔ Solana Program (Anchor)
                                ↓
                              Pinata (IPFS)
                                ↓
                          Encrypted PDF Storage
