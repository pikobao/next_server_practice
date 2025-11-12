import { createZodDto } from '@afilmory/framework'
import { z } from 'zod'

const updatePhotoDescriptionSchema = z
  .object({
    description: z.union([z.string().max(2000), z.null()]).optional(),
  })
  .transform(({ description }) => {
    if (typeof description !== 'string') {
      return { description: null }
    }

    const trimmed = description.trim()
    return {
      description: trimmed.length > 0 ? trimmed : null,
    }
  })

export class UpdatePhotoDescriptionDto extends createZodDto(updatePhotoDescriptionSchema) {}

export type UpdatePhotoDescriptionDto = z.infer<typeof updatePhotoDescriptionSchema>
