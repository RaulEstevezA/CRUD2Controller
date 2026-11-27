/**
 * Links window under the workspace: the source code and the other tools (personal_web_style
 * layouts/tool-page.md, "Enlaces finales"). The desktop download joins them once the desktop version exists.
 */
import { SOURCE_URL, TOOLS_URL } from '../../app/links.ts'
import { useI18n } from '../../i18n/useI18n.ts'
import './LinksPanel.css'

/** Source code and all tools. */
export function LinksPanel() {
  const { t } = useI18n()

  return (
    <section className="links window" aria-label={t.linksLabel}>
      <div className="actions">
        <a className="button" href={SOURCE_URL} target="_blank" rel="noopener">
          {t.sourceCode}
        </a>
        <a className="button" href={TOOLS_URL}>
          {t.allTools}
        </a>
      </div>
    </section>
  )
}
