import { Ajv } from 'ajv';
import addFormatsModule from 'ajv-formats';

// ajv-formats is CommonJS with `export default`: under nodenext the default import is the module object.
const addFormats = (addFormatsModule as unknown as typeof addFormatsModule.default);

/** The Ajv the tools use: every error is collected and `format: 'date'` is checked (real calendar days only). */
export function createToolAjv(): Ajv {
  return addFormats(new Ajv({ allErrors: true }));
}
