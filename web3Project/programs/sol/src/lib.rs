use anchor_lang::prelude::*;
use anchor_lang::system_program::{Transfer, transfer};
use anchor_lang::solana_program::pubkey::Pubkey;

// Ensure this ID matches your client and your latest deployment
declare_id!("7wD2DkyADDBcXnMkUUUfsacyXeHhBiDhBvZ451agrLcZ");

#[program]
pub mod access_control {
    use super::*;

    pub fn buy_access(
        ctx: Context<BuyAccess>,
        cid_hash: [u8; 32],     // 32-byte hash of the original CID
        encrypted_key: [u8; 32], // Fixed-size array
        amount: u64,
    ) -> Result<()> {
        let access = &mut ctx.accounts.access;
        access.cid_hash = cid_hash;
        access.encrypted_key = encrypted_key;
        access.amount = amount;
        access.owner = ctx.accounts.buyer_wallet.key(); // The buyer_wallet account

        msg!("Access account initialized/updated for CID Hash: {:?}", cid_hash);
        msg!("Encrypted key stored.");
        msg!("Owner (Buyer): {}", access.owner);
        msg!("Amount: {} lamports", access.amount);

        // --- START OF PAYMENT TRANSFER LOGIC ---
        let cpi_context = CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            Transfer {
                from: ctx.accounts.server.to_account_info(),
                to: ctx.accounts.creator_wallet.to_account_info(),
            },
        );
        transfer(cpi_context, amount)?;
        msg!("Transferred {} lamports from server to creator.", amount);
        // --- END OF PAYMENT TRANSFER LOGIC ---

        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(cid_hash: [u8; 32], encrypted_key: [u8; 32], amount: u64)]
pub struct BuyAccess<'info> {
    #[account(mut)]
    pub server: Signer<'info>,

    #[account(
        init_if_needed,
        payer = server,
        space = AccessAccount::LEN,
        seeds = [b"access", creator_wallet.key().as_ref(), cid_hash.as_ref()],
        bump
    )]
    pub access: Account<'info, AccessAccount>,

    /// CHECK: This account is read-only for its public key, not mutated directly.
    pub buyer_wallet: AccountInfo<'info>,

    #[account(mut)]
    /// CHECK: This account receives SOL from the transfer.
    pub creator_wallet: AccountInfo<'info>,

    pub system_program: Program<'info, System>,
}

#[account]
#[derive(Default)]
pub struct AccessAccount {
    pub cid_hash: [u8; 32],
    pub encrypted_key: [u8; 32],
    pub amount: u64,
    pub owner: Pubkey,
}

impl AccessAccount {
    pub const LEN: usize = 8 + 32 + 32 + 8 + 32;
}

#[error_code]
pub enum ErrorCode {
    #[msg("An error occurred.")]
    GenericError,
}