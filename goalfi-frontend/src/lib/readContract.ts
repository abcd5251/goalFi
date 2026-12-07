/**
 * Typed wrapper around `publicClient.readContract`.
 *
 * viem's `readContract` overloads only resolve when `strictNullChecks` is on;
 * this project has it off (see `tsconfig.app.json`), so direct call sites fail
 * to typecheck and end up casting their results individually. This keeps the
 * one necessary cast in a single place and hands back a properly typed value.
 */
export type ReadContractClient = {
  readContract: (params: unknown) => Promise<unknown>;
};

export type ReadContractParams = {
  address: `0x${string}`;
  abi: readonly unknown[];
  functionName: string;
  args?: readonly unknown[];
};

export function readContract<T>(client: ReadContractClient, params: ReadContractParams): Promise<T> {
  return client.readContract(params) as Promise<T>;
}
