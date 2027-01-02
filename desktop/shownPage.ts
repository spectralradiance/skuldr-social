const SHOW = '--show='
const PAGES =
  /^(?:contacts|people|pages(?:\/[a-z\d-]+)?|post\/did(?::|%3A)(?:plc|web)(?::|%3A)[\w.%:-]+\/[\w.~:%-]+)$/

/**
 * The page another Norn app asks to have shown, with `--show=contacts` or `--show=post/<did>/<id>`,
 * such as a post named in an answer in Gjallarhorn.
 */
export function shownPage(argv: readonly string[]): string | undefined {
  const page = argv.find((arg) => arg.startsWith(SHOW))?.slice(SHOW.length)
  return page && PAGES.test(page) && !page.includes('..') ? `/${page}` : undefined
}
