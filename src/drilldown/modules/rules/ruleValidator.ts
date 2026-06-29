import type {
  DrilldownRulesType,
  FilterRuleType
} from '../../types/index.js';

import { findMatcherHandler } from '../matchers/index.js';

class Filter {
  static validate(filter: FilterRuleType, path: string): string[] {
    const errors: string[] = [];

    if (filter.property === '') {
      errors.push(`${path}: missing 'property' field`);
    }

    if (filter.type === 'value' && !Array.isArray(filter.values)) {
      errors.push(`${path}: value filter requires 'values' array`);
    }

    return errors;
  }
}

class GroupNodeValidator {
  static validate(node: DrilldownRulesType, path: string[], errors: string[]): void {
    const pathStr = path.join('.');

    if (node.filter !== undefined) {
      for (let idx = 0; idx < node.filter.length; idx++) {
        const filterItem = node.filter[idx];

        if (filterItem !== undefined) {
          const filterErrors = Filter.validate(filterItem, `${pathStr}.filter[${idx}]`);

          errors.push(...filterErrors);
        }
      }
    }

    if (node.group !== undefined) {
      for (let idx = 0; idx < node.group.length; idx++) {
        const groupRule = node.group[idx];

        if (groupRule === undefined) {
          continue;
        }

        const groupPath = `${pathStr}.group[${idx}]`;

        if (groupRule.property === '') {
          errors.push(`${groupPath}: missing 'property' field`);
        }

        if (groupRule.values !== undefined) {
          for (let valueIdx = 0; valueIdx < groupRule.values.length; valueIdx++) {
            const valueDef = groupRule.values[valueIdx];

            if (valueDef === undefined) {
              continue;
            }

            const valuePath = `${groupPath}.values[${valueIdx}]`;
            const handler = findMatcherHandler(valueDef);

            if (handler !== null) {
              const validationErrors = handler.validate(valueDef, valuePath);

              errors.push(...validationErrors);
            }
            else {
              errors.push(`${valuePath}: must have 'match', 'min'/'max', 'cidr', 'semver', 'after'/'before', 'sequential', or 'start'/'end' field`);
            }

            if (valueDef.rules !== undefined) {
              const nestedPath = [
                ...path,
                `group[${idx}].values[${valueIdx}].rules`
              ];

              GroupNodeValidator.validate(valueDef.rules, nestedPath, errors);
            }
          }
        }
      }
    }
  }
}

/**
 * Validates drilldown rules for structural correctness.
 */
export const ruleValidator = {
  /**
   * Validates drilldown rules and returns validation results.
   * @param rules - The drilldown rules to validate
   * @returns Object with valid boolean and errors array
   */
  'validate': function (rules: DrilldownRulesType): { 'errors': string[]
    'valid': boolean; } {
    const errors: string[] = [];

    GroupNodeValidator.validate(rules, ['rules'], errors);

    return {
      'errors': errors,
      'valid': errors.length === 0
    };
  }
};
