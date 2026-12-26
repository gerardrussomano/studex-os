# Quotes signed as contracts: design

Approved by the founder on 26 December 2026. The decisions and their reasons are in `docs/DECISIONS.md` (118-131).

## Why

A Studex customer should get the quote and the general conditions in one document and sign both at once, online, on a phone, with what Dutch consumer law asks for.

## Goals and limits

- One PDF: parties, service, price and payments, conditions, withdrawal form, statements and signatures.
- Existing quotes, Faro and organisations don't change.
- The app doesn't write legal texts, choose a VAT rate, issue invoices or move money.

## Approaches

1. **A second flow on the same quote (chosen).** Numbering, lines, projects and invoices are reused.
2. A separate "contracts" module: cleaner tables, but two places for the same sale.
3. An outside signing service: less code, but a cost per contract, another processor with data of minors, and no withdrawal function.

## Parts

| Part                                           | Where                                                                            |
| ---------------------------------------------- | -------------------------------------------------------------------------------- |
| Versions of the conditions                     | `terms_versions`, `lib/terms`, Settings → General conditions                     |
| Contract as it would go out, and what stops it | `lib/agreements/model.ts`                                                        |
| Sending, links, signing, final PDF             | `lib/agreements/service.ts`, `links.ts`, `lib/pdf/agreement.tsx`                 |
| Payments and their draft invoices              | `quote_payments`, `lib/agreements/payments.ts`                                   |
| Withdrawal and refund                          | `withdrawals`, `lib/agreements/withdrawal.ts`                                    |
| Customer's pages                               | `app/firma/[token]`, `app/desistir`                                              |
| Founders' pages                                | `app/(app)/invoices/quotes/[id]/agreement.tsx`, `app/(app)/invoices/withdrawals` |

States: draft → sent → viewed → partly signed → accepted, and rejected, expired or withdrawn.
