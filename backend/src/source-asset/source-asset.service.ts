import { BadRequestException, Injectable } from '@nestjs/common';
import {
  SourceAssetStatus,
  SourceAssetType,
} from '@prisma/client';
import { extname } from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateSourceAssetDto } from './dto/create-source-asset.dto';

@Injectable()
export class SourceAssetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
  ) {}

  async createSourceAsset(
    uploadedById: string,
    dto: CreateSourceAssetDto,
    file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('file is required');
    }

    const normalizedOriginalFilename = this.normalizeOriginalFilename(file.originalname);
    const normalizedFile: Express.Multer.File = {
      ...file,
      originalname: normalizedOriginalFilename,
    };

    const saved = await this.storageService.saveFile(normalizedFile);
    const assetType = this.detectAssetType(normalizedOriginalFilename, file.mimetype);

    return this.prisma.sourceAsset.create({
      data: {
        assetType,
        originUri: dto.originUri,
        filePath: saved.path,
        originalFilename: saved.originalFilename,
        mimeType: file.mimetype,
        status: SourceAssetStatus.UPLOADED,
        uploadedById,
      },
    });
  }

  async listSourceAssets(query: PaginationQueryDto) {
    const skip = (query.page - 1) * query.pageSize;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.sourceAsset.findMany({
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
      }),
      this.prisma.sourceAsset.count(),
    ]);

    return {
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  private detectAssetType(
    originalFilename: string,
    mimeType?: string,
  ): SourceAssetType {
    const extension = extname(originalFilename).toLowerCase();

    if (mimeType?.includes('pdf') || extension === '.pdf') {
      return SourceAssetType.PDF;
    }

    if (mimeType?.includes('wordprocessingml') || extension === '.docx') {
      return SourceAssetType.DOCX;
    }

    if (mimeType === 'application/msword' || extension === '.doc') {
      return SourceAssetType.DOC;
    }

    if (mimeType?.startsWith('text/') || extension === '.txt') {
      return SourceAssetType.TXT;
    }

    if (mimeType?.startsWith('image/')) {
      return SourceAssetType.IMAGE;
    }

    if (mimeType?.startsWith('audio/')) {
      return SourceAssetType.AUDIO;
    }

    if (mimeType?.startsWith('video/')) {
      return SourceAssetType.VIDEO;
    }

    return SourceAssetType.WEB;
  }

  private normalizeOriginalFilename(originalFilename: string) {
    if (!originalFilename) {
      return originalFilename;
    }

    try {
      const decoded = Buffer.from(originalFilename, 'latin1').toString('utf8');
      return decoded.includes('\uFFFD') ? originalFilename : decoded;
    } catch {
      return originalFilename;
    }
  }
}
