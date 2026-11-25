import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class PlaceDetailsDto {
  /**
   * Google place id — either the bare `places.id` value the search endpoint
   * returns (`ChIJ…`) or a full `places/ChIJ…` resource name. The service
   * normalizes it and re-validates against a strict pattern before use.
   */
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  placeId!: string;
}
