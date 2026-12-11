import { matchRoutes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { routes } from '../../router/routes'
import { ACTIVITY_PATH } from './questKeys'

describe('quest card links', () => {
  it.each(Object.entries(ACTIVITY_PATH))('%s leads to a page that exists', (_activity, path) => {
    const matched = matchRoutes(routes, path)
    expect(matched).not.toBeNull()
    // the catch-all "not found" routes do not count
    expect(matched!.at(-1)!.route.path).not.toBe('*')
  })
})
