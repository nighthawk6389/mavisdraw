import { Ledger } from '@acme/ledger-client';

const ledger = new Ledger();

export async function bill(order: { id: string; total: number }) {
  await ledger.createEntry({ account: 'receivables', amount: order.total, ref: order.id });
}
