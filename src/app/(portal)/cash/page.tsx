import { CashPage } from '@/features/cash/cash';
export const metadata = { title: 'خرید و فروش دلار نقدی' };
export default async function Page({ searchParams }: { searchParams: Promise<{ sell?: string }> }) {
  return <CashPage depositUsd={(await searchParams).sell === 'USD'} />;
}
