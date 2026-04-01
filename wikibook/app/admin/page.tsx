import { BooksOverview } from '../../components/admin/books-overview';
import { AdminShell } from '../../components/admin-shell';

export default function AdminPage() {
  return (
    <AdminShell>
      <BooksOverview />
    </AdminShell>
  );
}
