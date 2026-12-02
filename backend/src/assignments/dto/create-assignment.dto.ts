import { IsDateString, IsUUID } from 'class-validator';

export class CreateAssignmentDto {
  @IsUUID('4', { message: 'activityId debe ser un UUID válido' })
  activityId!: string;

  @IsUUID('4', { message: 'classroomId debe ser un UUID válido' })
  classroomId!: string;

  /** Fecha límite en formato ISO 8601, p. ej. 2026-12-20T23:59:00Z */
  @IsDateString({}, { message: 'dueDate debe ser una fecha ISO 8601 válida' })
  dueDate!: string;
}
