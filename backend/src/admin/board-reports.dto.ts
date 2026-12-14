import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { boardReportReasonEnum, boardReportStatusEnum } from '../db/schema';
import type { BoardReport } from '../db/schema';

function trim({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class SubmitBoardReportDto {
  @IsUUID('4')
  boardId!: string;

  @IsIn(boardReportReasonEnum.enumValues)
  reason!: BoardReport['reason'];

  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  details!: string;
}

export class SubmitUserReportDto {
  @IsIn(boardReportReasonEnum.enumValues)
  reason!: BoardReport['reason'];

  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  details!: string;
}

export class BoardReportQueueDto {
  @IsIn(boardReportStatusEnum.enumValues)
  status: BoardReport['status'] = 'OPEN';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  page = 1;
}

export class ReviewBoardReportDto {
  @IsIn(['RESOLVED', 'DISMISSED'])
  status!: 'RESOLVED' | 'DISMISSED';

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  note!: string;
}
