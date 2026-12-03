// The light claim shape the server view layer hands to pages.
export interface ClaimLite {
  id: string;
  section: string;
  sub?: string | null;
  quote: string;
  type: string;
}
