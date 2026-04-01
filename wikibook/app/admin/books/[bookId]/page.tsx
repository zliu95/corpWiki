import { BookDetailManager } from '../../../../components/admin/book-detail-manager';
import { AdminShell } from '../../../../components/admin-shell';

export default async function AdminBookPage({
  params,
}: {
  params: Promise<{ bookId: string }>;
}) {
  const { bookId } = await params;

  return (
    <AdminShell>
      <BookDetailManager bookId={bookId} />
    </AdminShell>
  );
}
