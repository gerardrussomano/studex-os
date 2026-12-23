import "server-only";

/**
 * Hook for e-signing, which is out of scope for now. A provider implements this
 * and is returned by `signatureProvider`; `requestSignature` in ./service then
 * works, and its webhook reports back through `setSignatureStatus`.
 * The columns are in generated_documents (signature_*).
 */
export interface SignatureProvider {
  name: string;
  /** Sends the PDF to be signed and returns the provider's reference. */
  request(doc: {
    title: string;
    pdf: Uint8Array;
    signer: { name: string; email: string };
  }): Promise<{
    ref: string;
  }>;
}
let current: SignatureProvider | null = null;
export const signatureProvider = () => current;
/** For the integration to come, and for tests. */
export const useSignatureProvider = (p: SignatureProvider | null) => {
  current = p;
};
