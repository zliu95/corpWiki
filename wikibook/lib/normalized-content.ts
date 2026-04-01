type ArtifactLike = {
  artifactKey: string;
  artifactType: string;
  description?: string | null;
};

export function injectArtifactMarkdown(
  content: string | null | undefined,
  artifacts: ArtifactLike[],
  resolveArtifactUrl: (artifactKey: string) => string,
) {
  if (!content) {
    return '';
  }

  const artifactMap = new Map(artifacts.map((artifact) => [artifact.artifactKey, artifact]));

  return content.replace(/^>\s*附件引用：(.+)$/gm, (_, refsRaw: string) => {
    const refs = refsRaw
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    const rendered = refs
      .map((ref) => {
        const artifact = artifactMap.get(ref);
        if (!artifact) {
          return `> 附件：${ref}`;
        }
        if (artifact.artifactType === 'image') {
          const alt = artifact.description?.trim() || artifact.artifactKey;
          return `![${alt}](${resolveArtifactUrl(artifact.artifactKey)})`;
        }
        return `> 附件：${artifact.description ?? artifact.artifactKey} (${artifact.artifactType})`;
      })
      .join('\n\n');

    return rendered || _;
  });
}
