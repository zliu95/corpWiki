import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, isAbsolute, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

@Injectable()
export class StorageService {
  constructor(private readonly configService: ConfigService) {}

  getStorageRoot(): string {
    const configured = this.configService.get<string>('STORAGE_ROOT') ?? './uploads';
    return isAbsolute(configured) ? configured : resolve(process.cwd(), configured);
  }

  async saveFile(
    file: Pick<Express.Multer.File, 'buffer' | 'originalname'>,
    prefix = 'source-assets',
  ): Promise<{ path: string; originalFilename: string }> {
    const storageRoot = this.getStorageRoot();
    const targetDir = join(storageRoot, prefix);

    await mkdir(targetDir, { recursive: true });

    const extension = extname(file.originalname);
    const filename = `${randomUUID()}${extension}`;
    const absolutePath = join(targetDir, filename);

    await writeFile(absolutePath, file.buffer);

    return {
      path: absolutePath,
      originalFilename: file.originalname,
    };
  }
}
