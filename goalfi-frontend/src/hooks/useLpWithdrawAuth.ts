import { useCallback } from "react";
import { useAccount } from "wagmi";
import { getTypesForEIP712Domain, serializeTypedData, type Address, type Hex } from "viem";
import {
  createLpWithdrawMessage, LP_WITHDRAW_DOMAIN, LP_WITHDRAW_TYPES,
  type LpWithdrawAction, type SignedLpWithdrawPayload,
} from "@/lib/lpWithdrawAuth";

export function useLpWithdrawAuth() {
  const { connector } = useAccount();
  return useCallback(async (
    wallet: Address, action: LpWithdrawAction, amount = 0n, maxFee = 0n, withdrawalId = "",
  ): Promise<SignedLpWithdrawPayload> => {
    const message = createLpWithdrawMessage(wallet, action, amount, maxFee, withdrawalId);
    if (!connector) throw new Error("Connect wallet first.");
    // Ask the connector's provider directly instead of wagmi's signTypedData. wagmi first checks
    // `wallet` against the account list it persisted when the session connected, and that list
    // can still hold only the owner EOA after the CDP user gained its smart account — it then
    // throws `Account "0x…" not found for connector "CDP"`. The CDP provider owns the answer:
    // for a smart-account user it signs the Coinbase Smart Wallet wrapper the server and the
    // vault verify over ERC-1271, and it refuses any address the user does not own.
    const provider = (await connector.getProvider()) as {
      request(args: { method: string; params: unknown[] }): Promise<unknown>;
    };
    const signature = (await provider.request({
      method: "eth_signTypedData_v4",
      params: [
        wallet,
        serializeTypedData({
          domain: LP_WITHDRAW_DOMAIN,
          // The wire format carries the domain's own type list; without it viem serializes an
          // empty domain and the signature would cover the wrong hash.
          types: { EIP712Domain: getTypesForEIP712Domain({ domain: LP_WITHDRAW_DOMAIN }), ...LP_WITHDRAW_TYPES },
          primaryType: "LpWithdraw",
          message,
          // viem's generics cannot follow the widened `types` map; the shape is checked by the test.
        } as never),
      ],
    })) as Hex;
    return {
      message: {
        ...message,
        amount: message.amount.toString(),
        maxFee: message.maxFee.toString(),
        deadline: message.deadline.toString(),
      },
      signature,
    };
  }, [connector]);
}
