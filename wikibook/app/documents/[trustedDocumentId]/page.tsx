import { DocumentViewer } from '../../../components/document-viewer';

export default async function TrustedDocumentPage({
  params,
}: {
  params: Promise<{ trustedDocumentId: string }>;
}) {
  const { trustedDocumentId } = await params;
  return <DocumentViewer trustedDocumentId={trustedDocumentId} />;
}
