/**
 * ControlDensity — shared compact sizing classes for reusable controls.
 *
 * @module
 */

export const ControlDensity = {
  'button': {
    'compact': 'h-7 rounded-md gap-1 px-2 text-xs has-[>svg]:px-2',
    'default': 'h-9 px-4 py-2 has-[>svg]:px-3',
    'icon': 'size-9',
    'iconCompact': 'size-7',
    'lg': 'h-10 rounded-md px-6 has-[>svg]:px-4',
    'sm': 'h-8 rounded-md gap-1.5 px-3 text-xs has-[>svg]:px-2.5'
  },
  'checkbox': {
    'compact': 'size-3.5 rounded-md',
    'default': 'size-4 rounded-lg',
    'table': 'size-3.5 rounded-md'
  },
  'input': {
    'compact': 'h-7 px-2 py-1 text-xs',
    'default': 'h-9 px-3 py-1 text-base md:text-sm',
    'rail': 'h-6 px-2 py-0.5 text-xs',
    'table': 'h-7 px-2 py-1 text-xs'
  },
  'select': {
    'compact': 'h-7 px-2 py-1 text-xs',
    'default': 'h-9 px-3 py-2 text-sm',
    'rail': 'h-6 px-2 py-0.5 text-xs',
    'sm': 'h-8 px-3 py-2 text-sm',
    'table': 'h-7 px-2 py-1 text-xs'
  },
  'slider': {
    'compact': {
      'thumb': 'size-3.5',
      'track': 'data-[orientation=horizontal]:h-1'
    },
    'default': {
      'thumb': 'size-4',
      'track': 'data-[orientation=horizontal]:h-1.5'
    },
    'rail': {
      'thumb': 'size-3',
      'track': 'data-[orientation=horizontal]:h-1'
    },
    'table': {
      'thumb': 'size-3.5',
      'track': 'data-[orientation=horizontal]:h-1'
    }
  },
  'switch': {
    'compact': {
      'root': 'h-4 w-7',
      'thumb': 'size-3.5'
    },
    'default': {
      'root': 'h-[1.15rem] w-8',
      'thumb': 'size-4'
    },
    'table': {
      'root': 'h-4 w-7',
      'thumb': 'size-3.5'
    }
  },
  'table': {
    'cell': {
      'compact': 'p-1 text-xs',
      'default': 'p-2',
      'wrap': 'p-2 whitespace-normal break-words'
    },
    'head': {
      'compact': 'h-8 px-1 text-xs',
      'default': 'h-10 px-2',
      'wrap': 'h-10 px-2 whitespace-normal break-words'
    }
  },
  'textarea': {
    'compact': 'min-h-12 px-2 py-1 text-xs',
    'default': 'min-h-16 px-3 py-2 text-base md:text-sm',
    'rail': 'min-h-10 px-2 py-1 text-xs'
  }
};
