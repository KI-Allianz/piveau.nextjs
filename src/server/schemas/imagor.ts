import { z } from "zod";

export const ImagorSignParamsSchema = z.object({
  sources: z.array(z.string().min(1)).min(1).max(50),
});
