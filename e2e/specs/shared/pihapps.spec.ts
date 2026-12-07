// Takes the lab specs of the pihapps module (@pih/pihapps-e2e) into this repo's run. They ask the server what it has and skip what does not apply.
// To leave some out: includeSpecs({ except: ['<spec name>'] }); to run only some: includeSpecs({ only: ['<spec name>'] }).
import { includeSpecs } from '@pih/pihapps-e2e/src/include-specs';

includeSpecs();
