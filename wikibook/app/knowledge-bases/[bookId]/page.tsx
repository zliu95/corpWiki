import { notFound } from 'next/navigation';
import { KnowledgeBasePreview } from '../../../components/knowledge-base-preview';
import {
  getKnowledgeBase,
  getKnowledgeBaseEntries,
  getKnowledgeBaseEntry,
  getKnowledgeBaseToc,
} from '../../../lib/api';

export default async function KnowledgeBasePage({
  params,
}: {
  params: Promise<{ bookId: string }>;
}) {
  const { bookId } = await params;

  try {
    const knowledgeBase = await getKnowledgeBase(bookId);
    const [toc, entries] = await Promise.all([
      getKnowledgeBaseToc(bookId),
      getKnowledgeBaseEntries(bookId),
    ]);
    const firstEntry = entries.items[0]
      ? await getKnowledgeBaseEntry(bookId, entries.items[0].id)
      : null;

    return (
      <KnowledgeBasePreview
        knowledgeBase={knowledgeBase}
        toc={toc}
        entries={entries.items}
        initialEntry={firstEntry}
      />
    );
  } catch {
    notFound();
  }
}
