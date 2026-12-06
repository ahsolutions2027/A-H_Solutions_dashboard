/**
 * The names of the main script and main stylesheet inside a page's HTML. A new release changes at least one of them,
 * including a release that only changes the look. Files loaded later on demand are deliberately not counted.
 */
export const bundleOf = (html: string) => {
  const files = [...new Set([...html.matchAll(/\/assets\/index-[\w-]+\.(?:js|css)/g)].map(match => match[0]))].sort();
  return files.length ? files.join(' ') : null;
};
