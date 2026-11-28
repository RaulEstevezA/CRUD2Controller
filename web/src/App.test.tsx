// @vitest-environment jsdom
/**
 * Interface tests of the root component: the screen renders with the header and footer of the website.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from './App.tsx'
import { resetTakenAtStart } from './app/handoff.ts'
import { I18nProvider } from './i18n/I18nProvider.tsx'

function renderApp() {
  return render(
    <I18nProvider>
      <App />
    </I18nProvider>,
  )
}

describe('App', () => {
  beforeEach(() => {
    localStorage.setItem('lang', 'en')
    sessionStorage.clear()
    resetTakenAtStart()
  })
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

  it('presents the tool and says it works locally', () => {
    renderApp()
    expect(screen.getByRole('heading', { level: 1, name: 'CRUD2Controller' })).not.toBeNull()
    expect(screen.getByText('Processed locally')).not.toBeNull()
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

  it('relates the outside objects of an example to the components in the design pane', async () => {
    renderApp()
    fireEvent.click(screen.getByRole('button', { name: 'Online shop (Java)' }))
    const objects = await screen.findByRole('list', { name: 'Outside objects of ProductService' })
    expect(objects.textContent).toContain('CreateProductRequest')
    expect(objects.textContent).toContain('no match for displayPrice')
  })

  it('opens with the CRUD DB2CRUD handed over, read once', () => {
    const service =
      'package app;\n\npublic class Product {\n    private Long id;\n    private String name;\n}\n\npublic class ProductService {\n    public Product getProduct(Long id) { return null; }\n}\n'
    const contract = {
      format: 'crud-contract',
      version: 1,
      stack: { language: 'java' },
      services: [
        { name: 'ProductService', entity: 'Product', key: ['id'], operations: [{ name: 'getProduct', kind: 'get', errors: ['notFound'] }] },
      ],
    }
    const handoff = {
      format: 'crud-handoff',
      version: 1,
      from: 'db2crud',
      files: [{ path: 'src/main/java/app/ProductService.java', content: service }],
      contract: JSON.stringify(contract),
    }
    sessionStorage.setItem('crud2controller.incoming', JSON.stringify(handoff))
    renderApp()
    expect(screen.getByText(/CRUD received from DB2CRUD · Java · 1 service/)).not.toBeNull()
    expect(sessionStorage.getItem('crud2controller.incoming')).toBeNull()
  })
})
