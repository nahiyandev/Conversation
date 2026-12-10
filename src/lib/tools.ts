import { Type, type FunctionDeclaration, type Tool } from '@google/genai';

export const desktopFunctionDeclarations: FunctionDeclaration[] = [
  {
    name: 'move_mouse',
    description:
      'Move the mouse cursor to the specified (x, y) pixel coordinates on the primary screen.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        x: {
          type: Type.NUMBER,
          description: 'Horizontal pixel coordinate (0 is left edge).',
        },
        y: {
          type: Type.NUMBER,
          description: 'Vertical pixel coordinate (0 is top edge).',
        },
      },
      required: ['x', 'y'],
    },
  },
  {
    name: 'click',
    description: 'Click the mouse button at the current cursor position.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        button: {
          type: Type.STRING,
          description: 'Mouse button to click: "left", "right", or "middle". Defaults to "left".',
        },
      },
    },
  },
  {
    name: 'double_click',
    description: 'Double-click the mouse button at the current cursor position.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        button: {
          type: Type.STRING,
          description: 'Mouse button to double-click: "left", "right", or "middle". Defaults to "left".',
        },
      },
    },
  },
  {
    name: 'type_text',
    description: 'Type the given text string on the keyboard.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        text: {
          type: Type.STRING,
          description: 'The text to type.',
        },
      },
      required: ['text'],
    },
  },
  {
    name: 'press_key',
    description:
      'Press and release a single keyboard key (for example: "enter", "tab", "escape", "backspace", "space", "up", "down", "left", "right", "f5", "a").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        key: {
          type: Type.STRING,
          description: 'Name of the key to press.',
        },
      },
      required: ['key'],
    },
  },
  {
    name: 'hotkey',
    description:
      'Press a combination of keys simultaneously (for example: ["ctrl", "c"], ["ctrl", "v"], ["alt", "tab"], ["ctrl", "shift", "s"]).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        keys: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Ordered list of key names to hold together.',
        },
      },
      required: ['keys'],
    },
  },
  {
    name: 'scroll',
    description: 'Scroll the mouse wheel in a direction by a given amount.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        direction: {
          type: Type.STRING,
          description: 'Scroll direction: "up", "down", "left", or "right".',
        },
        amount: {
          type: Type.NUMBER,
          description: 'Scroll amount in steps (for example: 300).',
        },
      },
      required: ['direction', 'amount'],
    },
  },
  {
    name: 'get_screen_size',
    description: 'Get the width and height of the primary screen in pixels.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'take_screenshot',
    description:
      'Capture a screenshot of the current primary screen so you can inspect what is visible and aim cursor coordinates accurately.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'open_app_or_website',
    description:
      'Open a website URL or a desktop application by name when the user asks (for example "open YouTube" or "open Notepad"). If the name matches multiple apps, ask the user which one to open.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target: {
          type: Type.STRING,
          description:
            'The website URL, domain, or desktop application name/path to open.',
        },
      },
      required: ['target'],
    },
  },
  {
    name: 'take_note',
    description:
      'Save a spoken note with a timestamp to the local notes file when the user asks to take or save a note.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        content: {
          type: Type.STRING,
          description: 'The text content of the note to save.',
        },
      },
      required: ['content'],
    },
  },
  {
    name: 'get_time_and_date',
    description:
      'Return the current local time, date, weekday, and timezone when the user asks what time or date it is.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

export const desktopTools: Tool[] = [
  {
    functionDeclarations: desktopFunctionDeclarations,
  },
];
