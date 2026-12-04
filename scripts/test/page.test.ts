// SPDX-License-Identifier: CECILL-C
// The pure parts of the end-to-end page helpers (ADR 0007, sections 2 and 4): which file serves
// an address, which addresses the origin guard refuses, and the CDP commands of a composition and
// of a key press.
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  classify,
  clickEvents,
  compositionCommands,
  contentTypeOf,
  dragStartEvents,
  fileFor,
  keyEvents,
  touchEvents,
} from '../lib/page.ts'

const ROOT = '/app/dist/e2e'

describe('fileFor', () => {
  it('serves the files of the pages folder under https://belisama.test/', () => {
    expect(fileFor('https://belisama.test/editor.html', ROOT)).toBe(join(ROOT, 'editor.html'))
    expect(fileFor('https://belisama.test/editor.js?v=1#top', ROOT)).toBe(join(ROOT, 'editor.js'))
    expect(fileFor('https://belisama.test/', ROOT)).toBe(join(ROOT, 'index.html'))
    expect(fileFor('https://belisama.test/a%20b.css', ROOT)).toBe(join(ROOT, 'a b.css'))
  })

  it('serves nothing outside the folder or the origin', () => {
    expect(fileFor('https://belisama.test/a%2F..%2F..%2Fsecret', ROOT)).toBeUndefined()
    expect(fileFor('https://belisama.test/%2e%2e/%2e%2e/etc/passwd', ROOT)).toBe(
      join(ROOT, 'etc/passwd'),
    )
    expect(fileFor('https://belisama.test.example/editor.html', ROOT)).toBeUndefined()
    expect(fileFor('https://belisama.test:8443/editor.html', ROOT)).toBeUndefined()
    expect(fileFor('http://belisama.test/editor.html', ROOT)).toBeUndefined()
  })
})

describe('classify', () => {
  it('tells the served origin, local schemes and every other origin apart', () => {
    expect(classify('https://belisama.test/editor.html')).toBe('served')
    expect(classify('data:image/png;base64,AAAA')).toBe('local')
    expect(classify('blob:https://belisama.test/0b1c')).toBe('local')
    expect(classify('about:blank')).toBe('local')
    for (const url of [
      'https://example.org/x.png',
      'http://belisama.test/editor.html',
      'https://belisama.test.example/',
      'wss://belisama.test/socket',
      'chrome-extension://abc/x.js',
    ]) {
      expect(classify(url)).toBe('foreign')
    }
  })
})

describe('contentTypeOf', () => {
  it('names the types of the pages, their scripts, styles and images', () => {
    expect(contentTypeOf('editor.html')).toBe('text/html; charset=utf-8')
    expect(contentTypeOf('editor.js')).toBe('text/javascript; charset=utf-8')
    expect(contentTypeOf('style.css')).toBe('text/css; charset=utf-8')
    expect(contentTypeOf('x.png')).toBe('image/png')
    expect(contentTypeOf('x.svg')).toBe('image/svg+xml')
    expect(contentTypeOf('x.bin')).toBe('application/octet-stream')
  })
})

const PROCESS = {
  method: 'Input.dispatchKeyEvent',
  params: {
    type: 'rawKeyDown',
    key: 'Process',
    code: '',
    windowsVirtualKeyCode: 229,
    nativeVirtualKeyCode: 229,
  },
}

describe('compositionCommands', () => {
  it('sends a 229 "Process" key down before each update and before the commit, as an IME does', () => {
    expect(compositionCommands(['´', 'é'], 'é')).toEqual([
      PROCESS,
      {
        method: 'Input.imeSetComposition',
        params: { text: '´', selectionStart: 1, selectionEnd: 1 },
      },
      PROCESS,
      {
        method: 'Input.imeSetComposition',
        params: { text: 'é', selectionStart: 1, selectionEnd: 1 },
      },
      PROCESS,
      { method: 'Input.insertText', params: { text: 'é' } },
    ])
  })

  it('sends a key pressed during the composition as the 229 key down only, never as itself', () => {
    expect(compositionCommands(['k', { key: 'Enter' }, 'ka'], 'か')).toEqual([
      PROCESS,
      {
        method: 'Input.imeSetComposition',
        params: { text: 'k', selectionStart: 1, selectionEnd: 1 },
      },
      { ...PROCESS, params: { ...PROCESS.params, code: 'Enter' } },
      PROCESS,
      {
        method: 'Input.imeSetComposition',
        params: { text: 'ka', selectionStart: 2, selectionEnd: 2 },
      },
      PROCESS,
      { method: 'Input.insertText', params: { text: 'か' } },
    ])
  })

  it('leaves the composition open without a commit, and commits one alone', () => {
    expect(compositionCommands(['´'])).toEqual([
      PROCESS,
      {
        method: 'Input.imeSetComposition',
        params: { text: '´', selectionStart: 1, selectionEnd: 1 },
      },
    ])
    expect(compositionCommands([], 'é')).toEqual([
      PROCESS,
      { method: 'Input.insertText', params: { text: 'é' } },
    ])
  })
})

describe('compositionCommands with a selection', () => {
  it('selects part of the composed text, as an input method converting a clause does', () => {
    expect(compositionCommands([{ text: 'kana', selection: [0, 4] }])).toEqual([
      PROCESS,
      {
        method: 'Input.imeSetComposition',
        params: { text: 'kana', selectionStart: 0, selectionEnd: 4 },
      },
    ])
  })
})

describe("compositionCommands with Safari's key form", () => {
  it('sends the key under its own name with key code 229, and its modifiers', () => {
    expect(
      compositionCommands([
        { key: 'Enter', keyCode: 229 },
        { key: 'b', keyCode: 229, modifiers: ['Control'] },
        { key: '/', keyCode: 229 },
      ]),
    ).toEqual([
      {
        method: 'Input.dispatchKeyEvent',
        params: {
          type: 'rawKeyDown',
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 229,
          nativeVirtualKeyCode: 229,
          modifiers: 0,
        },
      },
      {
        method: 'Input.dispatchKeyEvent',
        params: {
          type: 'rawKeyDown',
          key: 'b',
          code: 'KeyB',
          windowsVirtualKeyCode: 229,
          nativeVirtualKeyCode: 229,
          modifiers: 2,
        },
      },
      {
        method: 'Input.dispatchKeyEvent',
        params: {
          type: 'rawKeyDown',
          key: '/',
          code: 'Slash',
          windowsVirtualKeyCode: 229,
          nativeVirtualKeyCode: 229,
          modifiers: 0,
        },
      },
    ])
  })
})

describe('touchEvents', () => {
  it('taps a point: one touch start and one touch end, as a finger does', () => {
    expect(touchEvents(12.5, 40)).toEqual([
      { type: 'touchStart', touchPoints: [{ x: 12.5, y: 40 }] },
      { type: 'touchEnd', touchPoints: [] },
    ])
  })
})

describe('clickEvents', () => {
  it('clicks a point: a move there, then a press and a release of the left button', () => {
    expect(clickEvents({ x: 10, y: 20 })).toEqual([
      { type: 'mouseMoved', x: 10, y: 20, button: 'none', buttons: 0 },
      { type: 'mousePressed', x: 10, y: 20, button: 'left', buttons: 1, clickCount: 1 },
      { type: 'mouseReleased', x: 10, y: 20, button: 'left', buttons: 0, clickCount: 1 },
    ])
  })
})

describe('dragStartEvents', () => {
  it('presses the mouse on the source, then moves it at the same height with the button held', () => {
    expect(dragStartEvents({ x: 10, y: 20 })).toEqual([
      { type: 'mouseMoved', x: 10, y: 20, button: 'none', buttons: 0 },
      { type: 'mousePressed', x: 10, y: 20, button: 'left', buttons: 1, clickCount: 1 },
      { type: 'mouseMoved', x: 12, y: 20, button: 'left', buttons: 1 },
      { type: 'mouseMoved', x: 15, y: 20, button: 'left', buttons: 1 },
      { type: 'mouseMoved', x: 20, y: 20, button: 'left', buttons: 1 },
    ])
  })
})

describe('keyEvents', () => {
  it('types a character with its text, and releases it', () => {
    expect(keyEvents('a')).toEqual([
      {
        type: 'keyDown',
        key: 'a',
        code: 'KeyA',
        windowsVirtualKeyCode: 65,
        text: 'a',
        modifiers: 0,
      },
      { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 0 },
    ])
    expect(keyEvents('/')[0]).toEqual({
      type: 'keyDown',
      key: '/',
      code: 'Slash',
      windowsVirtualKeyCode: 191,
      text: '/',
      modifiers: 0,
    })
    expect(keyEvents('é')[0]).toEqual({
      type: 'keyDown',
      key: 'é',
      code: '',
      windowsVirtualKeyCode: 0,
      text: 'é',
      modifiers: 0,
    })
  })

  it('sends named keys, and keys with Control, Alt or Meta, as raw key downs without text', () => {
    expect(keyEvents('Enter')[0]).toEqual({
      type: 'keyDown',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
      text: '\r',
      modifiers: 0,
    })
    expect(keyEvents('Tab', ['Shift'])[0]).toEqual({
      type: 'rawKeyDown',
      key: 'Tab',
      code: 'Tab',
      windowsVirtualKeyCode: 9,
      modifiers: 8,
    })
    expect(keyEvents('z', ['Control'])[0]).toEqual({
      type: 'rawKeyDown',
      key: 'z',
      code: 'KeyZ',
      windowsVirtualKeyCode: 90,
      modifiers: 2,
    })
    expect(keyEvents('ArrowLeft', ['Alt', 'Meta'])[1]).toEqual({
      type: 'keyUp',
      key: 'ArrowLeft',
      code: 'ArrowLeft',
      windowsVirtualKeyCode: 37,
      modifiers: 5,
    })
  })

  it('sends the keys of a context menu: Shift-F10 and the ContextMenu key', () => {
    expect(keyEvents('F10', ['Shift'])[0]).toEqual({
      type: 'rawKeyDown',
      key: 'F10',
      code: 'F10',
      windowsVirtualKeyCode: 121,
      modifiers: 8,
    })
    expect(keyEvents('ContextMenu')[0]).toEqual({
      type: 'rawKeyDown',
      key: 'ContextMenu',
      code: 'ContextMenu',
      windowsVirtualKeyCode: 93,
      modifiers: 0,
    })
  })

  it('reports a shifted digit with the code and key code of its digit, as a US layout does', () => {
    expect(keyEvents('*', ['Control', 'Shift'])[0]).toEqual({
      type: 'rawKeyDown',
      key: '*',
      code: 'Digit8',
      windowsVirtualKeyCode: 56,
      modifiers: 10,
    })
  })

  it('reports Ctrl+Shift+9 as a US layout does: the key "(" with the code and key code of 9', () => {
    expect(keyEvents('(', ['Control', 'Shift'])[0]).toEqual({
      type: 'rawKeyDown',
      key: '(',
      code: 'Digit9',
      windowsVirtualKeyCode: 57,
      modifiers: 10,
    })
  })

  it('refuses a key it does not know', () => {
    expect(() => keyEvents('Hyper')).toThrow('unknown key "Hyper"')
  })
})
