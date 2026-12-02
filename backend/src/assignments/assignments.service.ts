import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAssignmentDto } from './dto/create-assignment.dto';

@Injectable()
export class AssignmentsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Publica una actividad hacia un salón o tutoría con fecha límite.
   * El profesor solo puede publicar actividades y salones propios (404 si son de otro).
   * La primera publicación fija `publishedAt` de la actividad (lo usan las badges).
   */
  async create(teacherId: string, dto: CreateAssignmentDto) {
    const dueDate = new Date(dto.dueDate);
    if (dueDate.getTime() <= Date.now()) {
      throw new BadRequestException({
        error: 'VALIDATION_ERROR',
        message: 'La fecha límite debe ser futura.',
        field: 'dueDate',
      });
    }

    const activity = await this.prisma.teacherActivity.findFirst({
      where: { id: dto.activityId, teacherId },
    });
    if (!activity) {
      throw new NotFoundException('La actividad no existe.');
    }

    const classroom = await this.prisma.classroom.findFirst({
      where: { id: dto.classroomId, teacherId },
    });
    if (!classroom) {
      throw new NotFoundException('El salón no existe.');
    }

    const existente = await this.prisma.assignment.findUnique({
      where: {
        activityId_classroomId: { activityId: activity.id, classroomId: classroom.id },
      },
    });
    if (existente) {
      throw new ConflictException('Esta actividad ya fue publicada en ese salón.');
    }

    return this.prisma.$transaction(async (tx) => {
      const assignment = await tx.assignment.create({
        data: { activityId: activity.id, classroomId: classroom.id, dueDate },
      });
      if (!activity.publishedAt) {
        await tx.teacherActivity.update({
          where: { id: activity.id },
          data: { publishedAt: assignment.createdAt },
        });
      }
      return assignment;
    });
  }
}
