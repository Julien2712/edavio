import { ToolRegistry } from '@/core/tools/registry'
import { documentEditor } from './document'
import { pdfEditor } from './pdf'
import { presentationEditor } from './presentation'
import { spreadsheetEditor } from './spreadsheet'
import {
  fileCompressor,
  imageCompressor,
  officeCompressor,
  archiveTool,
  mediaCompressor,
  imageViewer,
  textReader,
  ebookReader,
  pdfImages,
  psdConverter,
  imageTrace,
  pdfSvg,
  exifViewer,
  qrTool,
  imageResize,
  findReplace,
  pdfRedact,
  pdfForm,
  spreadsheetConverter,
  mediaConverter,
  documentConverter,
  documentReader,
  imageConverter,
  pdfCompressor,
  videoDownloader,
  pdfOrganizer,
  pdfProtect,
  pdfOcr,
  pdfUnlock,
  pdfWatermark,
  pdfNumbers,
  pdfSign,
  pdfCompare,
} from './future'

// Adding a new tool = create its module + register it here. Nothing else changes.
ToolRegistry.register(pdfEditor)
  .register(documentEditor)
  .register(spreadsheetEditor)
  .register(presentationEditor)
  .register(documentReader)
  .register(imageViewer)
  .register(textReader)
  .register(ebookReader)
  .register(pdfCompressor)
  .register(fileCompressor)
  .register(imageCompressor)
  .register(officeCompressor)
  .register(archiveTool)
  .register(mediaCompressor)
  .register(imageConverter)
  .register(documentConverter)
  .register(pdfImages)
  .register(psdConverter)
  .register(imageTrace)
  .register(pdfSvg)
  .register(exifViewer)
  .register(qrTool)
  .register(imageResize)
  .register(findReplace)
  .register(pdfRedact)
  .register(pdfForm)
  .register(spreadsheetConverter)
  .register(mediaConverter)
  .register(pdfOrganizer)
  .register(pdfProtect)
  .register(pdfOcr)
  .register(pdfUnlock)
  .register(pdfWatermark)
  .register(pdfNumbers)
  .register(pdfSign)
  .register(pdfCompare)
  .register(videoDownloader)

export { ToolRegistry }
