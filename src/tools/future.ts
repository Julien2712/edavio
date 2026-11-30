import { lazy } from 'react'
import { Download as DownloadIcon, GitCompare, Hash, LockOpen, PenLine, Stamp, LayoutGrid, Lock as LockIcon, BookOpen, BookText, FileArchive, FileCode, FileImage, FileOutput, Files, Film, Image, Images, Minimize2, Music, ScanText, Table2, Layers, Spline, FileCode2, MapPinOff, QrCode, Crop, Replace, EyeOff, ListChecks } from 'lucide-react'
import type { ToolModule } from '@/core/tools/types'

/** Placeholders so the shell already shows the platform roadmap. */

// ── Sections whose interface exists but whose features come later ─────────────

export const documentReader: ToolModule = {
  id: 'document-reader',
  section: 'read',
  category: 'reader',
  nameKey: 'tools.documentReader.name',
  descriptionKey: 'tools.documentReader.description',
  icon: BookOpen,
  route: '/read',
  features: [],
  acceptedMimeTypes: ['application/pdf'],
  status: 'available',
  component: lazy(() => import('./read/DocumentReader')),
}

export const pdfCompressor: ToolModule = {
  id: 'pdf-compressor',
  section: 'compress',
  category: 'compression',
  nameKey: 'tools.pdfCompressor.name',
  descriptionKey: 'tools.pdfCompressor.description',
  icon: Minimize2,
  route: '/compress',
  features: [],
  acceptedMimeTypes: ['application/pdf'],
  status: 'available',
  component: lazy(() => import('./compress/CompressorPage')),
}

export const imageConverter: ToolModule = {
  id: 'image-converter',
  section: 'convert',
  category: 'conversion',
  nameKey: 'tools.imageConverter.name',
  descriptionKey: 'tools.imageConverter.description',
  icon: Images,
  route: '/convert/images',
  features: [],
  acceptedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
  status: 'available',
  component: lazy(() => import('./convert/ConvertPages').then((m) => ({ default: m.ImageConverterPage }))),
}

export const documentConverter: ToolModule = {
  id: 'document-converter',
  section: 'convert',
  category: 'conversion',
  nameKey: 'tools.documentConverter.name',
  descriptionKey: 'tools.documentConverter.description',
  icon: FileOutput,
  route: '/convert/documents',
  features: [],
  acceptedMimeTypes: ['application/pdf'],
  status: 'available',
  component: lazy(() => import('./convert/ConvertPages').then((m) => ({ default: m.DocumentConverterPage }))),
}

export const fileCompressor: ToolModule = {
  id: 'file-compressor',
  section: 'compress',
  category: 'compression',
  nameKey: 'tools.fileCompressor.name',
  descriptionKey: 'tools.fileCompressor.description',
  icon: Minimize2,
  route: '/compress/files',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./compress/CompressorPage').then((m) => ({ default: m.makeCompressorPage('file-compressor') }))),
}

export const imageCompressor: ToolModule = {
  id: 'image-compressor',
  section: 'compress',
  category: 'compression',
  nameKey: 'tools.imageCompressor.name',
  descriptionKey: 'tools.imageCompressor.description',
  icon: FileImage,
  route: '/compress/images',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./compress/CompressorPage').then((m) => ({ default: m.makeCompressorPage('image-compressor') }))),
}

export const officeCompressor: ToolModule = {
  id: 'office-compressor',
  section: 'compress',
  category: 'compression',
  nameKey: 'tools.officeCompressor.name',
  descriptionKey: 'tools.officeCompressor.description',
  icon: Files,
  route: '/compress/office',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./compress/CompressorPage').then((m) => ({ default: m.makeCompressorPage('office-compressor') }))),
}

export const archiveTool: ToolModule = {
  id: 'archive-tool',
  section: 'compress',
  category: 'compression',
  nameKey: 'tools.archiveTool.name',
  descriptionKey: 'tools.archiveTool.description',
  icon: FileArchive,
  route: '/compress/archives',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./compress/ArchivePage')),
}

export const mediaCompressor: ToolModule = {
  id: 'media-compressor',
  section: 'compress',
  category: 'compression',
  nameKey: 'tools.mediaCompressor.name',
  descriptionKey: 'tools.mediaCompressor.description',
  icon: Film,
  route: '/compress/media',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./compress/CompressorPage').then((m) => ({ default: m.makeCompressorPage('media-compressor') }))),
}

export const imageViewer: ToolModule = {
  id: 'image-viewer',
  section: 'read',
  category: 'reader',
  nameKey: 'tools.imageViewer.name',
  descriptionKey: 'tools.imageViewer.description',
  icon: Image,
  route: '/read/images',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./read/ImageViewer')),
}

export const textReader: ToolModule = {
  id: 'text-reader',
  section: 'read',
  category: 'reader',
  nameKey: 'tools.textReader.name',
  descriptionKey: 'tools.textReader.description',
  icon: FileCode,
  route: '/read/text',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./read/TextReader')),
}

export const ebookReader: ToolModule = {
  id: 'ebook-reader',
  section: 'read',
  category: 'reader',
  nameKey: 'tools.ebookReader.name',
  descriptionKey: 'tools.ebookReader.description',
  icon: BookText,
  route: '/read/ebooks',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./read/EbookReader')),
}

export const pdfImages: ToolModule = {
  id: 'pdf-images',
  section: 'convert',
  category: 'conversion',
  nameKey: 'tools.pdfImages.name',
  descriptionKey: 'tools.pdfImages.description',
  icon: ScanText,
  route: '/convert/pdf-images',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./convert/ConvertPages').then((m) => ({ default: m.PdfImagesPage }))),
}

export const psdConverter: ToolModule = {
  id: 'psd-converter',
  section: 'convert',
  category: 'conversion',
  nameKey: 'tools.psdConverter.name',
  descriptionKey: 'tools.psdConverter.description',
  icon: Layers,
  route: '/convert/psd',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./convert/VectorPages').then((m) => ({ default: m.PsdConverterPage }))),
}

export const imageTrace: ToolModule = {
  id: 'image-trace',
  section: 'convert',
  category: 'conversion',
  nameKey: 'tools.imageTrace.name',
  descriptionKey: 'tools.imageTrace.description',
  icon: Spline,
  route: '/convert/vectorize',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./convert/VectorPages').then((m) => ({ default: m.ImageTracePage }))),
}

export const pdfSvg: ToolModule = {
  id: 'pdf-svg',
  section: 'convert',
  category: 'conversion',
  nameKey: 'tools.pdfSvg.name',
  descriptionKey: 'tools.pdfSvg.description',
  icon: FileCode2,
  route: '/convert/pdf-svg',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./convert/VectorPages').then((m) => ({ default: m.PdfSvgPage }))),
}

export const exifViewer: ToolModule = {
  id: 'exif-viewer',
  section: 'convert',
  category: 'conversion',
  nameKey: 'tools.exifViewer.name',
  descriptionKey: 'tools.exifViewer.description',
  icon: MapPinOff,
  route: '/convert/exif',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./convert/ExifTool')),
}

export const qrTool: ToolModule = {
  id: 'qr-tool',
  section: 'convert',
  category: 'conversion',
  nameKey: 'tools.qrTool.name',
  descriptionKey: 'tools.qrTool.description',
  icon: QrCode,
  route: '/convert/qr',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./convert/QrTool')),
}

export const imageResize: ToolModule = {
  id: 'image-resize',
  section: 'convert',
  category: 'conversion',
  nameKey: 'tools.imageResize.name',
  descriptionKey: 'tools.imageResize.description',
  icon: Crop,
  route: '/convert/resize',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./convert/ImageResize').then((m) => ({ default: m.ImageResizePage }))),
}

export const findReplace: ToolModule = {
  id: 'find-replace',
  section: 'convert',
  category: 'documents',
  nameKey: 'tools.findReplace.name',
  descriptionKey: 'tools.findReplace.description',
  icon: Replace,
  route: '/convert/find-replace',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./document/FindReplace')),
}

export const pdfRedact: ToolModule = {
  id: 'pdf-redact',
  section: 'pdf',
  category: 'pdf',
  nameKey: 'tools.pdfRedact.name',
  descriptionKey: 'tools.pdfRedact.description',
  icon: EyeOff,
  route: '/pdf-tools/redact',
  features: [],
  acceptedMimeTypes: ['application/pdf'],
  status: 'available',
  component: lazy(() => import('./pdftools/PdfRedact')),
}

export const pdfForm: ToolModule = {
  id: 'pdf-form',
  section: 'pdf',
  category: 'pdf',
  nameKey: 'tools.pdfForm.name',
  descriptionKey: 'tools.pdfForm.description',
  icon: ListChecks,
  route: '/pdf-tools/form',
  features: [],
  acceptedMimeTypes: ['application/pdf'],
  status: 'available',
  component: lazy(() => import('./pdftools/PdfForm')),
}

export const spreadsheetConverter: ToolModule = {
  id: 'spreadsheet-converter',
  section: 'convert',
  category: 'conversion',
  nameKey: 'tools.spreadsheetConverter.name',
  descriptionKey: 'tools.spreadsheetConverter.description',
  icon: Table2,
  route: '/convert/spreadsheets',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./convert/ConvertPages').then((m) => ({ default: m.SpreadsheetConverterPage }))),
}

export const mediaConverter: ToolModule = {
  id: 'media-converter',
  section: 'convert',
  category: 'conversion',
  nameKey: 'tools.mediaConverter.name',
  descriptionKey: 'tools.mediaConverter.description',
  icon: Music,
  route: '/convert/media',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./convert/ConvertPages').then((m) => ({ default: m.MediaConverterPage }))),
}

export const videoDownloader: ToolModule = {
  id: 'video-downloader',
  section: 'download',
  category: 'conversion',
  nameKey: 'tools.videoDownloader.name',
  descriptionKey: 'tools.videoDownloader.description',
  icon: DownloadIcon,
  route: '/download',
  features: [],
  acceptedMimeTypes: [],
  status: 'available',
  component: lazy(() => import('./convert/DownloadPage')),
}

export const pdfOrganizer: ToolModule = {
  id: 'pdf-organizer',
  section: 'pdf',
  category: 'pdf',
  nameKey: 'tools.pdfOrganizer.name',
  descriptionKey: 'tools.pdfOrganizer.description',
  icon: LayoutGrid,
  route: '/pdf-tools/organize',
  features: [],
  acceptedMimeTypes: ['application/pdf'],
  status: 'available',
  component: lazy(() => import('./pdftools/PdfOrganizer')),
}

export const pdfProtect: ToolModule = {
  id: 'pdf-protect',
  section: 'pdf',
  category: 'pdf',
  nameKey: 'tools.pdfProtect.name',
  descriptionKey: 'tools.pdfProtect.description',
  icon: LockIcon,
  route: '/pdf-tools/protect',
  features: [],
  acceptedMimeTypes: ['application/pdf'],
  status: 'available',
  component: lazy(() => import('./pdftools/PdfProtect')),
}

export const pdfOcr: ToolModule = {
  id: 'pdf-ocr',
  section: 'pdf',
  category: 'pdf',
  nameKey: 'tools.pdfOcr.name',
  descriptionKey: 'tools.pdfOcr.description',
  icon: ScanText,
  route: '/pdf-tools/ocr',
  features: [],
  acceptedMimeTypes: ['application/pdf'],
  status: 'available',
  component: lazy(() => import('./pdftools/PdfOcr')),
}

export const pdfUnlock: ToolModule = {
  id: 'pdf-unlock',
  section: 'pdf',
  category: 'pdf',
  nameKey: 'tools.pdfUnlock.name',
  descriptionKey: 'tools.pdfUnlock.description',
  icon: LockOpen,
  route: '/pdf-tools/unlock',
  features: [],
  acceptedMimeTypes: ['application/pdf'],
  status: 'available',
  component: lazy(() => import('./pdftools/PdfUnlock')),
}

export const pdfWatermark: ToolModule = {
  id: 'pdf-watermark',
  section: 'pdf',
  category: 'pdf',
  nameKey: 'tools.pdfWatermark.name',
  descriptionKey: 'tools.pdfWatermark.description',
  icon: Stamp,
  route: '/pdf-tools/watermark',
  features: [],
  acceptedMimeTypes: ['application/pdf'],
  status: 'available',
  component: lazy(() => import('./pdftools/PdfStamp').then((m) => ({ default: m.PdfWatermarkPage }))),
}

export const pdfNumbers: ToolModule = {
  id: 'pdf-numbers',
  section: 'pdf',
  category: 'pdf',
  nameKey: 'tools.pdfNumbers.name',
  descriptionKey: 'tools.pdfNumbers.description',
  icon: Hash,
  route: '/pdf-tools/numbers',
  features: [],
  acceptedMimeTypes: ['application/pdf'],
  status: 'available',
  component: lazy(() => import('./pdftools/PdfStamp').then((m) => ({ default: m.PdfNumbersPage }))),
}

export const pdfSign: ToolModule = {
  id: 'pdf-sign',
  section: 'pdf',
  category: 'pdf',
  nameKey: 'tools.pdfSign.name',
  descriptionKey: 'tools.pdfSign.description',
  icon: PenLine,
  route: '/pdf-tools/sign',
  features: [],
  acceptedMimeTypes: ['application/pdf'],
  status: 'available',
  component: lazy(() => import('./pdftools/PdfStamp').then((m) => ({ default: m.PdfSignPage }))),
}

export const pdfCompare: ToolModule = {
  id: 'pdf-compare',
  section: 'pdf',
  category: 'pdf',
  nameKey: 'tools.pdfCompare.name',
  descriptionKey: 'tools.pdfCompare.description',
  icon: GitCompare,
  route: '/pdf-tools/compare',
  features: [],
  acceptedMimeTypes: ['application/pdf'],
  status: 'available',
  component: lazy(() => import('./pdftools/PdfCompare')),
}
