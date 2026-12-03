// The light seal shape the server view layer hands to pages.
export interface SealLite {
  id: string;
  root: string;
  count: number;
  tx?: string;
  slot?: number;
  signer?: string;
  at: string;
  cluster: string;
  memo: string;
}
