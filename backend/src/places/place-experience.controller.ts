import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import type { AuthUser } from '../auth/auth.service';
import { PlaceExperienceService } from './place-experience.service';

class PlaceReviewDto {
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsOptional()
  @IsString()
  @MaxLength(800)
  body?: string;
}

class PlaceWeatherDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;
}

@Controller('places/catalog/places/:id')
export class PlaceExperienceController {
  constructor(private readonly experience: PlaceExperienceService) {}

  @Get('reviews')
  @Public()
  reviews(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.experience.reviews(id, user?.id);
  }

  @Put('reviews/me')
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @HttpCode(204)
  setReview(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: PlaceReviewDto,
  ) {
    return this.experience.setReview(id, user.id, body.rating, body.body);
  }

  @Delete('reviews/me')
  @HttpCode(204)
  removeReview(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.experience.removeReview(id, user.id);
  }

  @Get('boards')
  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  boards(@Param('id') id: string) {
    return this.experience.publicBoards(id);
  }

  @Get('weather')
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  weather(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PlaceWeatherDto,
  ) {
    return this.experience.weather(id, query.date);
  }
}
