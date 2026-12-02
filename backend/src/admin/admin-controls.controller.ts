import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  AccountStateDto,
  CollaboratorRoleDto,
  DeleteAccountDto,
  StaffAccessDto,
} from './admin-controls.dto';
import { AdminControlsService } from './admin-controls.service';
import { AdminGuard } from './admin.guard';
import { AdminPageDto } from './admin-management.dto';

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminControlsController {
  constructor(private readonly controls: AdminControlsService) {}

  @Get('capabilities')
  @Header('Cache-Control', 'private, no-store')
  capabilities(@CurrentUser() actor: AuthUser) {
    return this.controls.capabilities(actor.id);
  }

  @Get('audit')
  @Header('Cache-Control', 'private, no-store')
  audit(@Query() query: AdminPageDto) {
    return this.controls.audit(query.page);
  }

  @Patch('accounts/:id/state')
  state(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AccountStateDto,
  ) {
    return this.controls.setAccountState(
      actor.id,
      id,
      dto.state === 'SUSPENDED',
    );
  }

  @Patch('accounts/:id/staff')
  staff(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StaffAccessDto,
  ) {
    return this.controls.setStaff(actor.id, id, dto.role === 'STAFF');
  }

  @Post('accounts/:id/delete')
  deleteAccount(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeleteAccountDto,
  ) {
    return this.controls.deleteAccount(actor.id, id, dto.confirmId);
  }

  @Get('boards/:id/collaborators')
  @Header('Cache-Control', 'private, no-store')
  collaborators(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: AdminPageDto,
  ) {
    return this.controls.collaborators(id, query.page);
  }

  @Patch('boards/:id/collaborators/:memberId')
  collaborator(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() dto: CollaboratorRoleDto,
  ) {
    return this.controls.updateCollaborator(actor.id, id, memberId, dto.role);
  }

  @Delete('boards/:id/collaborators/:memberId')
  removeCollaborator(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ) {
    return this.controls.updateCollaborator(actor.id, id, memberId, null);
  }
}
