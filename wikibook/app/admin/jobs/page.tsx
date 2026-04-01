import { JobsPage } from '../../../components/admin/jobs-page';
import { AdminShell } from '../../../components/admin-shell';

export default function AdminJobsPage() {
  return (
    <AdminShell>
      <JobsPage />
    </AdminShell>
  );
}
