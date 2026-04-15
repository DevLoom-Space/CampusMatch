
import uuid
from django.db import models

class Campus(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    
    name = models.CharField(max_length=100)
    short_code = models.CharField(max_length=20, unique=True) # e.g KU, UoN, etc.
    
    #store domains as a list of strings, e.g ["ku.edu", "students.ku.edu"]
    domains = models.JSONField(default=list, blank=True)
    
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    

    

    
    class Meta:
        ordering = ["name"]
        verbose_name_plural = "Campuses"
    
    
    def __str__(self):
        return f"{self.short_code} - {self.name}"