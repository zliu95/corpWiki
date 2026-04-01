'use client';

import { useEffect, useState } from 'react';
import {
  getAnalysisJobs,
  getSourceAssets,
  getTrustedDocuments,
  type AnalysisJobSummary,
  type SourceAssetSummary,
  type TrustedDocumentSummary,
} from '../../lib/api';
import { DocumentsManager } from './documents-manager';

export function DocumentsPage() {
  const [sourceAssets, setSourceAssets] = useState<SourceAssetSummary[]>([]);
  const [trustedDocuments, setTrustedDocuments] = useState<TrustedDocumentSummary[]>([]);
  const [analysisJobs, setAnalysisJobs] = useState<AnalysisJobSummary[]>([]);

  useEffect(() => {
    void refresh();
  }, []);

  async function refresh() {
    const [assetResult, trustedResult, analysisResult] = await Promise.all([
      getSourceAssets(),
      getTrustedDocuments(),
      getAnalysisJobs(),
    ]);

    setSourceAssets(assetResult.items);
    setTrustedDocuments(trustedResult.items);
    setAnalysisJobs(analysisResult.items);
  }

  return (
    <DocumentsManager
      sourceAssets={sourceAssets}
      trustedDocuments={trustedDocuments}
      analysisJobs={analysisJobs}
      onRefresh={refresh}
    />
  );
}
