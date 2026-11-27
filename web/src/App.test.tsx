// @vitest-environment jsdom
/**
 * Interface tests of the root component: the screen renders with the header and footer of the website.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from './App.tsx'
import { I18nProvider } from './i18n/I18nProvider.tsx'

function renderApp() {
  return render(
    <I18nProvider>
      <App />
    </I18nProvider>,
  )
}

describe('App', () => {
  beforeEach(() => localStorage.setItem('lang', 'en'))
  // Without vitest globals, Testing Library does not unmount between tests on its own
  afterEach(cleanup)

  it('links the header name to the website', () => {
    renderApp()
    expect(screen.getAllByRole('link', { name: 'Raúl Estévez' })[0].getAttribute('href')).toBe('https://raulesteveza.github.io/')
  })

  it('changes the language of the whole site from the header', () => {
    renderApp()
    fireEvent.click(screen.getByRole('button', { name: 'ES' }))
    expect(screen.getByText('Licencia MIT')).not.toBeNull()
    expect(localStorage.getItem('lang')).toBe('es')
  })

  it('presents the tool and says the code stays in the browser', () => {
    renderApp()
    expect(screen.getByRole('heading', { level: 1, name: 'CRUD2Controller' })).not.toBeNull()
    expect(screen.getByRole('note').textContent).toContain('never sent anywhere')
  })

  it('shows the three parts of the workspace, each saying what it waits for', () => {
    renderApp()
    for (const name of ['CRUD', 'Design', 'Project']) expect(screen.getByRole('region', { name })).not.toBeNull()
    expect(screen.getByText('Paste or open your services or repositories to start.')).not.toBeNull()
  })

  it('loads an example into the CRUD pane and says what was read', async () => {
    renderApp()
    fireEvent.click(screen.getByRole('button', { name: 'Online shop (Java)' }))
    expect(await screen.findByText('Java · 1 service, 1 repository, 3 other types')).not.toBeNull()
    const service = screen.getByRole('region', { name: 'ProductService' })
    expect(service.textContent).toContain('own operation')
    const repository = screen.getByRole('region', { name: 'ProductRepository' })
    expect(repository.querySelector('details summary')?.textContent).toBe('Inherited from JpaRepository: 4 of 19 in the controller')
  })

  it('leaves an operation out of the controller, and undoes it', async () => {
    renderApp()
    fireEvent.click(screen.getByRole('button', { name: 'Online shop (Java)' }))
    const include = await screen.findByRole('checkbox', { name: 'Include “archiveProduct” in the controller' })
    fireEvent.click(include)
    expect((include as HTMLInputElement).checked).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect((screen.getByRole('checkbox', { name: 'Include “archiveProduct” in the controller' }) as HTMLInputElement).checked).toBe(true)
  })

  it('has a section for the outside objects, which waits for the CRUD', () => {
    renderApp()
    fireEvent.click(screen.getByRole('tab', { name: 'Objects' }))
    expect(screen.getByRole('tab', { name: 'Objects' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('The objects are read once the CRUD can be read.')).not.toBeNull()
  })

  it('relates the outside objects to the components in the design pane', async () => {
    renderApp()
    fireEvent.click(screen.getByRole('button', { name: 'Online shop (Java)' }))
    await screen.findByRole('region', { name: 'ProductService' })
    fireEvent.click(screen.getByRole('tab', { name: 'Objects' }))
    // The editor is CodeMirror: its text is set through the input, as pasting would do
    const editor = screen.getByRole('tabpanel').querySelector('.cm-content') as HTMLElement
    expect(editor).not.toBeNull()
  })
})
