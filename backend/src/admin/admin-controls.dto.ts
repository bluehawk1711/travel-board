import { IsIn, IsUUID } from 'class-validator';

export class AccountStateDto {
  @IsIn(['ACTIVE', 'SUSPENDED'])
  state!: 'ACTIVE' | 'SUSPENDED';
}

export class StaffAccessDto {
  @IsIn(['STAFF', 'MEMBER'])
  role!: 'STAFF' | 'MEMBER';
}

export class DeleteAccountDto {
  @IsUUID('4')
  confirmId!: string;
}

export class CollaboratorRoleDto {
  @IsIn(['EDITOR', 'VIEWER'])
  role!: 'EDITOR' | 'VIEWER';
}
