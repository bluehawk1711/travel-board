import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsUUID,
} from 'class-validator';
import {
  MAX_GROUP_MEMBERS,
  type InviteRole,
} from '../../../../shared/collaboration';

export class InviteGroupMembersDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_GROUP_MEMBERS)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  userIds!: string[];
}

export class InviteBoardTravelersDto {
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_GROUP_MEMBERS)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  userIds?: string[];

  @IsOptional()
  @IsUUID('4')
  groupId?: string;

  @IsIn(['EDITOR', 'VIEWER'])
  role!: InviteRole;
}

export class RespondToInvitationDto {
  @IsBoolean()
  accept!: boolean;
}
