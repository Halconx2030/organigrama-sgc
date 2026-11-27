"""Excepciones tipadas de la capa de dominio SGC."""


class DomainError(Exception):
    """Error base para violaciones de reglas de negocio en el dominio."""


class ValidationError(DomainError):
    """Error al validar datos de entrada en fronteras del sistema."""


class CycleDetectedError(DomainError):
    """Error al intentar mover un nodo dentro de su propia rama."""


class StaffCannotHaveChildrenError(DomainError):
    """Error al intentar asignar subordinados a un cargo Staff lateral."""


class RootNodeError(DomainError):
    """Error al intentar eliminar, reordenar o degradar la raíz."""


class EntityNotFoundError(DomainError):
    """Error cuando no se encuentra un nodo, empresa u organigrama."""


class LastEntityError(DomainError):
    """Error al intentar eliminar la última empresa u organigrama."""
