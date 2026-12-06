import { createLocalFn } from '@okaybase/sdk'
import { z } from 'zod'

export const helloLocal = createLocalFn({
  name: 'helloLocal',
  input: z.object({ name: z.string().default('World') }),
  permissions: ['fs:workspace'],
  webFallback: 'desktop-required',
  handler: async ({ input, ctx }) => {
    const files = await ctx.fs.listDir('.')
    return {
      greeting: `Hello ${input.name} from OkayBase Desktop!`,
      workspaceFiles: files.slice(0, 20),
    }
  },
})
