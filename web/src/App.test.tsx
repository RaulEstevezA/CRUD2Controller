// @vitest-environment jsdom
/**
 * Interface tests of the root component: the single screen of the tool renders.
 */
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App.tsx'

describe('App', () => {
  it('renders the main region of the screen', () => {
    const { container } = render(<App />)
    expect(container.querySelector('main')).not.toBeNull()
  })
})
